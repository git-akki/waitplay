#!/usr/bin/env python3
"""Generate an illustrated WaitPlay workflow GIF (requires Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SIZE = (900, 520)
FONT_PATH = '/System/Library/Fonts/SFNS.ttf'
OUT = Path(__file__).resolve().parents[1] / 'assets' / 'waitplay-demo.gif'


def font(size):
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except OSError:
        return ImageFont.load_default()


def label(draw, x, y, words, size=22, color='#f6f7fb'):
    draw.text((x, y), words, font=font(size), fill=color)


def card(draw, bounds, fill='#252932', outline='#59606b', radius=18):
    draw.rounded_rectangle(bounds, radius=radius, fill=fill, outline=outline, width=2)


frames = []
for step in range(5):
    image = Image.new('RGB', SIZE, '#0c0e15')
    d = ImageDraw.Draw(image)
    card(d, (30, 72, 870, 490), '#181b23', '#414752', 28)
    label(d, 38, 22, 'WaitPlay', 29)
    label(d, 736, 29, 'AGENT FIRST', 14, '#a7aab2')
    for x, color in [(56, '#ff5f57'), (78, '#febc2e'), (100, '#28c840')]:
        d.ellipse((x, 95, x+12, 107), fill=color)
    label(d, 688, 92, '● AI DONE' if step == 4 else '● AI THINKING', 16,
          '#76dfa0' if step == 4 else '#ffc067')
    d.line((30, 130, 870, 130), fill='#414752', width=2)

    if step == 0:
        label(d, 62, 155, 'Your prompt', 19, '#afb5bf')
        card(d, (62, 198, 838, 306))
        label(d, 86, 219, 'Build a personalized news feed', 28)
        label(d, 86, 263, 'with React and scalable ranking', 28)
        card(d, (62, 348, 838, 440), '#38291b', '#a77136')
        label(d, 86, 372, 'WaitPlay finds videos for this project…', 23, '#ffcf92')
    else:
        card(d, (62, 149, 208, 193), '#ef3e27', '#ef3e27', 21)
        label(d, 84, 159, 'Smart', 20)
        card(d, (221, 149, 349, 193), '#323640', '#535965', 21)
        label(d, 244, 159, 'My Feed', 20)
        label(d, 62, 214, 'For your React feed', 28)
        card(d, (652, 210, 838, 252), '#343943', '#676d77', 20)
        label(d, 669, 217, 'Normal', 17, '#acb2bd' if step >= 3 else '#ffffff')
        label(d, 757, 217, 'Scroll', 17, '#ffffff' if step >= 3 else '#acb2bd')
        if step < 3:
            for i, (title, sub, color) in enumerate([
                ('Personalized feeds', 'Ranking systems · 12 min', '#db503b'),
                ('React architecture', 'Practical guide · 18 min', '#6d59bb'),
            ]):
                y = 270 + 95*i
                card(d, (62, y, 838, y+84))
                card(d, (73, y+10, 194, y+74), color, color, 10)
                d.polygon([(125, y+27), (125, y+55), (148, y+41)], fill='white')
                label(d, 211, y+12, title, 23)
                label(d, 211, y+48, sub, 16, '#b6bbc5')
                label(d, 793, y+25, '▶', 21)
        else:
            card(d, (62, 270, 838, 458))
            card(d, (76, 284, 467, 444), '#514083', '#7767ab', 14)
            d.ellipse((243, 334, 303, 394), fill='#f8f6ff')
            d.polygon([(268, 348), (268, 380), (291, 364)], fill='#514083')
            label(d, 489, 302, 'Design a feed ranking', 23)
            label(d, 489, 341, 'Watch right here', 18, '#c4c9d2')
            label(d, 489, 382, 'Personalized · React', 16, '#c4c9d2')
            if step == 4:
                card(d, (489, 412, 807, 446), '#224c39', '#419769', 13)
                label(d, 507, 414, 'Agent finished — jump back', 15, '#a5efbd')
    frames.append(image)

OUT.parent.mkdir(parents=True, exist_ok=True)
frames[0].save(OUT, save_all=True, append_images=frames[1:],
               duration=[1100, 1250, 1250, 1500, 1700], loop=0, optimize=True)
print(OUT)
