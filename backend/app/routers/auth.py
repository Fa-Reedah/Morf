from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.rate_limit import FailureThrottle
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_login_password,
    verify_password,
)
from app.db.models import User
from app.db.session import get_db
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RecoverRequest,
    RegisterRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserResponse,
)

router = APIRouter(prefix='/api/auth', tags=['auth'])

# 5 wrong passwords for one username from one address, or 20 from one address, in 15 minutes.
_account_throttle = FailureThrottle(max_failures=5, window_seconds=15 * 60)
_address_throttle = FailureThrottle(max_failures=20, window_seconds=15 * 60)


@router.post('/register', response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing_email = db.scalar(select(User).where(User.email == payload.email.lower()))
    existing_username = db.scalar(select(User).where(User.username == payload.username.lower()))
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail='An account with this email already exists.',
        )
    if existing_username:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='That username is already taken.')

    user = User(
        name=payload.name.strip(),
        username=payload.username.lower(),
        email=payload.email.lower(),
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post('/login', response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    login_value = payload.username.strip().lower()
    address = request.client.host if request.client else 'unknown'
    account_key = f'{login_value}|{address}'

    wait = max(_account_throttle.retry_after(account_key), _address_throttle.retry_after(address))
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f'Too many failed attempts. Try again in {max(1, round(wait / 60))} minute(s).',
            headers={'Retry-After': str(wait)},
        )

    # Accounts created before usernames existed can still log in with their email.
    user = db.scalar(select(User).where(or_(User.username == login_value, User.email == login_value)))
    if not verify_login_password(payload.password, user.hashed_password if user else None):
        _account_throttle.record_failure(account_key)
        _address_throttle.record_failure(address)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail='Incorrect username or password.',
        )

    _account_throttle.clear(account_key)
    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post('/change-password')
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Same limit as login, so a stolen session cannot be used to guess the current password.
    key = f'change-password|{current_user.id}'
    wait = _account_throttle.retry_after(key)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f'Too many failed attempts. Try again in {max(1, round(wait / 60))} minute(s).',
            headers={'Retry-After': str(wait)},
        )
    if not verify_password(payload.current_password, current_user.hashed_password):
        _account_throttle.record_failure(key)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Your current password is incorrect.')
    if verify_password(payload.new_password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Choose a password different from your current one.')

    current_user.hashed_password = hash_password(payload.new_password)
    db.commit()
    _account_throttle.clear(key)
    return {'message': 'Password updated.'}


@router.post('/recover')
def recover_password(payload: RecoverRequest, db: Session = Depends(get_db)):
    _ = db.scalar(select(User).where(User.email == payload.email.lower()))
    return {
        'message': 'If an account exists, recovery instructions will be sent once email delivery is configured.'
    }


@router.get('/me', response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch('/me', response_model=UserResponse)
def update_me(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.email and payload.email.lower() != current_user.email:
        conflict = db.scalar(select(User).where(User.email == payload.email.lower()))
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail='That email address is already in use.',
            )
        current_user.email = payload.email.lower()

    if payload.name:
        current_user.name = payload.name.strip()

    if payload.username and payload.username.lower() != current_user.username:
        conflict = db.scalar(select(User).where(User.username == payload.username.lower()))
        if conflict:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='That username is already taken.')
        current_user.username = payload.username.lower()

    db.commit()
    db.refresh(current_user)
    return current_user
