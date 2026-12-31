"""
Preset themes.

A preset is plain data: concrete colors, fonts and decoration rules. Keeping real values
in the preset is what makes "Christmas" look the same quality on every site. The AI editor
receives these values as a written brief (see build_theme_instruction) and applies them
to the site's own code.

This module has no dependencies so it is easy to test and to reuse.
"""

from typing import TypedDict


class Palette(TypedDict):
    background: str
    surface: str
    text: str
    muted_text: str
    accent: str
    accent_text: str  # text color used on top of the accent color
    accent_alt: str


class Fonts(TypedDict):
    heading: str  # a Google Fonts family name
    body: str


class Theme(TypedDict):
    id: str
    name: str
    tagline: str
    palette: Palette
    fonts: Fonts
    decorations: list[str]


PRESET_THEMES: list[Theme] = [
    {
        'id': 'halloween',
        'name': 'Halloween',
        'tagline': 'Dark purple, pumpkin orange, a little spooky.',
        'palette': {
            'background': '#14101a', 'surface': '#1f1827', 'text': '#f3ece4', 'muted_text': '#b9aec2',
            'accent': '#ff7a1a', 'accent_text': '#14101a', 'accent_alt': '#8a4fff',
        },
        'fonts': {'heading': 'Creepster', 'body': 'Inter'},
        'decorations': [
            'Cobweb shapes drawn as inline SVG in the top-left and top-right corners of the page, at about 8 to 12 percent of the page width.',
            'A row of small bat silhouettes (inline SVG) that drifts slowly across the top of the header.',
            'A soft orange glow behind the main headline and on button hover.',
            'Pumpkin orange underline under section headings.',
        ],
    },
    {
        'id': 'christmas',
        'name': 'Christmas',
        'tagline': 'Deep green, festive red and gold, with soft snowfall.',
        'palette': {
            'background': '#0f2a1d', 'surface': '#173a28', 'text': '#fdf6ee', 'muted_text': '#c9dccf',
            'accent': '#d62839', 'accent_text': '#ffffff', 'accent_alt': '#f2c14e',
        },
        'fonts': {'heading': 'Mountains of Christmas', 'body': 'Lato'},
        'decorations': [
            'Gentle snowfall: 30 to 40 small white dots drifting down on a fixed, full-screen layer behind the content.',
            'A thin red and gold striped band along the top edge of the header.',
            'Small bell and holly shapes (inline SVG) next to the main headline and section headings.',
            'Gold highlight on button hover.',
        ],
    },
    {
        'id': 'easter',
        'name': 'Easter',
        'tagline': 'Soft pastels, rounded shapes, light and fresh.',
        'palette': {
            'background': '#fbf7ff', 'surface': '#ffffff', 'text': '#2e2a3b', 'muted_text': '#5f5870',
            'accent': '#7c5cd6', 'accent_text': '#ffffff', 'accent_alt': '#f4a6c0',
        },
        'fonts': {'heading': 'Fredoka', 'body': 'Nunito'},
        'decorations': [
            'Pastel pink, mint and lilac egg shapes (inline SVG or CSS) scattered in the page background at low opacity.',
            'Very rounded corners (at least 20px) on cards, images and buttons.',
            'A soft pastel gradient strip under the header.',
            'Small flower shapes beside section headings.',
        ],
    },
    {
        'id': 'valentines',
        'name': "Valentine's Day",
        'tagline': 'Warm pinks and deep rose, romantic and soft.',
        'palette': {
            'background': '#fff5f7', 'surface': '#ffffff', 'text': '#3a1220', 'muted_text': '#7a4356',
            'accent': '#c2185b', 'accent_text': '#ffffff', 'accent_alt': '#ff8fab',
        },
        'fonts': {'heading': 'Playfair Display', 'body': 'Lato'},
        'decorations': [
            'Small floating heart shapes (inline SVG) rising slowly behind the hero section.',
            'A thin rose-pink divider with a small heart in the middle between sections.',
            'Rounded buttons with a soft pink shadow.',
        ],
    },
    {
        'id': 'new-year',
        'name': 'New Year',
        'tagline': 'Midnight blue-black with gold and silver sparkle.',
        'palette': {
            'background': '#0b0b14', 'surface': '#15152a', 'text': '#f7f3e8', 'muted_text': '#b4b0c4',
            'accent': '#d4af37', 'accent_text': '#0b0b14', 'accent_alt': '#c0c6d6',
        },
        'fonts': {'heading': 'Cinzel', 'body': 'Montserrat'},
        'decorations': [
            'Small gold and silver confetti pieces (CSS shapes) falling slowly on a fixed layer behind the content.',
            'A thin gold line under the header and above the footer.',
            'Gold text color on the main headline.',
        ],
    },
    {
        'id': 'eid',
        'name': 'Eid',
        'tagline': 'Deep teal and gold with crescents and lanterns.',
        'palette': {
            'background': '#0c2f2c', 'surface': '#124039', 'text': '#fbf6e9', 'muted_text': '#bcd3cc',
            'accent': '#e0b24a', 'accent_text': '#0c2f2c', 'accent_alt': '#7fd1b9',
        },
        'fonts': {'heading': 'Cormorant Garamond', 'body': 'Nunito'},
        'decorations': [
            'A crescent moon and a small star (inline SVG) in the top corner of the header.',
            'Two or three hanging lantern shapes (inline SVG) that sway gently at the top of the hero section.',
            'A subtle geometric pattern in the background at very low opacity.',
            'Gold underline under section headings.',
        ],
    },
    {
        'id': 'black-friday',
        'name': 'Black Friday',
        'tagline': 'Black and bright yellow, loud and high contrast for sales.',
        'palette': {
            'background': '#0a0a0a', 'surface': '#161616', 'text': '#ffffff', 'muted_text': '#bdbdbd',
            'accent': '#ffd60a', 'accent_text': '#0a0a0a', 'accent_alt': '#ff3b30',
        },
        'fonts': {'heading': 'Bebas Neue', 'body': 'Inter'},
        'decorations': [
            'A diagonal yellow and black caution-style stripe along the top edge of the header.',
            'Large, bold uppercase headings with tight letter spacing.',
            'Bright yellow buttons with a sharp (small radius) shape and a red hover state.',
        ],
    },
    {
        'id': 'summer-sale',
        'name': 'Summer Sale',
        'tagline': 'Sunny cream, ocean blue and warm orange.',
        'palette': {
            'background': '#fff9ec', 'surface': '#ffffff', 'text': '#17313d', 'muted_text': '#4b6470',
            'accent': '#0369a1', 'accent_text': '#ffffff', 'accent_alt': '#ff9f1c',
        },
        'fonts': {'heading': 'Baloo 2', 'body': 'Poppins'},
        'decorations': [
            'A wavy ocean-blue divider (inline SVG) at the bottom of the hero section.',
            'A simple sun shape (inline SVG) in the top-right corner of the hero section.',
            'Orange highlight on button hover and on price or discount labels.',
        ],
    },
]

_THEMES_BY_ID: dict[str, Theme] = {theme['id']: theme for theme in PRESET_THEMES}


def get_theme(theme_id: str | None) -> Theme | None:
    if not theme_id:
        return None
    return _THEMES_BY_ID.get(theme_id)


def public_theme(theme: Theme) -> dict:
    """What the app needs to show a theme in a picker."""
    return {
        'id': theme['id'],
        'name': theme['name'],
        'tagline': theme['tagline'],
        'palette': theme['palette'],
        'fonts': theme['fonts'],
    }


def build_theme_instruction(theme: Theme, extra_notes: str = '') -> str:
    """Write the brief the AI editor follows to apply a preset to a site."""
    p, f = theme['palette'], theme['fonts']
    lines = [
        f'Apply the "{theme["name"]}" theme to this website. Mood: {theme["tagline"]}',
        '',
        'Colors (use these exact values):',
        f'- Page background: {p["background"]}',
        f'- Cards, panels and header surfaces: {p["surface"]}',
        f'- Main text: {p["text"]}',
        f'- Secondary text: {p["muted_text"]}',
        f'- Accent color for buttons, links and highlights: {p["accent"]}',
        f'- Text on top of the accent color: {p["accent_text"]}',
        f'- Second accent for small highlights: {p["accent_alt"]}',
        '',
        'Fonts (Google Fonts):',
        f'- Headings: "{f["heading"]}", with a generic serif or sans-serif fallback',
        f'- Body text: "{f["body"]}", with a generic sans-serif fallback',
        '- Add one stylesheet link for these two fonts in the page head if it is not already there.',
        '',
        'Decorations:',
    ]
    lines += [f'- {item}' for item in theme['decorations']]
    lines += [
        '',
        'How to do it:',
        '- First look at how the site is styled (CSS variables, a stylesheet, utility classes or inline styles) and work in the same way.',
        '- Put all theme CSS in one clearly marked block that starts with the comment "/* morf-theme:start */" and ends with "/* morf-theme:end */". '
        'If a block like that already exists from an earlier theme, replace its contents instead of adding a second one.',
        '- Draw decorations with CSS or inline SVG. Do not load images from other websites.',
        '- Decorations must sit behind the content or at the edges, use pointer-events: none, and never cover text, links or buttons.',
        '- Any animation must stop under the prefers-reduced-motion setting.',
        '',
        'Rules:',
        '- Keep the site\'s wording, layout, structure, links and behavior unchanged. Do not add or remove text.',
        '- Keep logos and photos as they are.',
        '- Text must stay easy to read: at least 4.5 to 1 contrast against its background.',
        '- Make the change work on phone screens as well as desktop.',
    ]
    notes = extra_notes.strip()
    if notes:
        lines += ['', f'Extra notes from the developer: {notes}']
    return '\n'.join(lines)
