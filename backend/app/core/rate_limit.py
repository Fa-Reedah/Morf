import threading
import time
from collections import deque
from collections.abc import Callable


class FailureThrottle:
    """
    Counts failed attempts per key inside a sliding time window.

    It lives in the memory of one server process, so it resets when the server restarts
    and is not shared between several server copies. That is enough to slow down password
    guessing for now. Move it to a shared store (for example Redis) if Morf runs on
    several servers.
    """

    def __init__(
        self,
        max_failures: int,
        window_seconds: int,
        clock: Callable[[], float] = time.monotonic,
        max_keys: int = 10_000,
    ):
        self.max_failures = max_failures
        self.window_seconds = window_seconds
        self._clock = clock
        self._max_keys = max_keys
        self._failures: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _trim(self, key: str, now: float) -> deque[float]:
        attempts = self._failures.get(key)
        if attempts is None:
            return deque()
        while attempts and now - attempts[0] >= self.window_seconds:
            attempts.popleft()
        if not attempts:
            self._failures.pop(key, None)
        return attempts

    def retry_after(self, key: str) -> int:
        """Seconds to wait before this key may try again, or 0 if it is allowed now."""
        with self._lock:
            now = self._clock()
            attempts = self._trim(key, now)
            if len(attempts) < self.max_failures:
                return 0
            return max(1, int(self.window_seconds - (now - attempts[0])) + 1)

    def record_failure(self, key: str) -> None:
        with self._lock:
            now = self._clock()
            if key not in self._failures and len(self._failures) >= self._max_keys:
                for old_key in list(self._failures):
                    self._trim(old_key, now)
                if len(self._failures) >= self._max_keys:
                    self._failures.pop(next(iter(self._failures)))
            attempts = self._failures.setdefault(key, deque())
            self._trim(key, now)
            self._failures.setdefault(key, attempts).append(now)

    def clear(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)
