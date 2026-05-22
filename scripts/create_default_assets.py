#!/usr/bin/env python3
# =============================================================
# Default Asset Generator
# Creates basic pixel art SVG files for characters and weapons
# Output: assets/svg/characters/ and assets/svg/weapons/
# =============================================================

import os
from pathlib import Path
import math

SVG_OUTPUT_DIR = Path(__file__).parent.parent / 'assets' / 'svg'
DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']

def create_svg(filename, width, height, elements):
    """Create an SVG file with given elements"""
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">
  <defs>
    <style>
      .char-body {{ fill: #333; }}
      .char-skin {{ fill: #f5d5b8; }}
      .char-clothes {{ fill: #999; }}
      .char-accent {{ fill: #666; }}
    </style>
  </defs>
{elements}
</svg>'''
    return svg

def create_character_idle(character):
    """Create idle animation for a character"""
    colors = {
        'cowboy': {'primary': '#d4a574', 'accent': '#8b6914'},
        'commando': {'primary': '#2d5016', 'accent': '#1a3a0f'},
        'samurai': {'primary': '#9933cc', 'accent': '#663399'},
    }
    col = colors.get(character, {'primary': '#888', 'accent': '#666'})

    body = f'''  <circle cx="16" cy="12" r="5" fill="{col['primary']}"/>
  <rect x="10" y="17" width="12" height="10" fill="{col['primary']}"/>
  <rect x="9" y="15" width="3" height="8" fill="{col['accent']}"/>
  <rect x="14" y="15" width="3" height="8" fill="{col['accent']}"/>
  <ellipse cx="12" cy="28" rx="2" ry="3" fill="{col['accent']}"/>
  <ellipse cx="20" cy="28" rx="2" ry="3" fill="{col['accent']}"/>'''
    return body

def create_character_walk_frame(character, frame):
    """Create walk animation frame (4 frames for left-right animation)"""
    colors = {
        'cowboy': {'primary': '#d4a574', 'accent': '#8b6914'},
        'commando': {'primary': '#2d5016', 'accent': '#1a3a0f'},
        'samurai': {'primary': '#9933cc', 'accent': '#663399'},
    }
    col = colors.get(character, {'primary': '#888', 'accent': '#666'})

    # Simple walk cycle: 6 frames alternating leg positions
    leg_offsets = [
        (-2, 1),  # frame 1: left leg forward
        (-1, 0),  # frame 2
        (0, 0),   # frame 3: center
        (1, 0),   # frame 4
        (2, -1),  # frame 5: right leg forward
        (1, 0),   # frame 6
    ]
    offset_x, offset_y = leg_offsets[frame % 6]

    body = f'''  <circle cx="16" cy="12" r="5" fill="{col['primary']}"/>
  <rect x="10" y="17" width="12" height="10" fill="{col['primary']}"/>
  <ellipse cx="11" cy="28" rx="2" ry="3" fill="{col['accent']}" transform="translate({offset_x}, {offset_y})"/>
  <ellipse cx="21" cy="28" rx="2" ry="3" fill="{col['accent']}" transform="translate({-offset_x}, {-offset_y})"/>'''
    return body

def create_weapon(weapon, direction_index):
    """Create weapon for a specific direction"""
    # Direction angles: N=0°, NE=45°, E=90°, SE=135°, S=180°, SW=225°, W=270°, NW=315°
    angle = direction_index * 45

    weapons_data = {
        'pistol': {
            'color': '#555',
            'body': [(4, -1), (4, 1), (8, 1), (8, -1)],  # Simple rectangle
            'barrel': [(8, -0.5), (8, 0.5), (14, 0.5), (14, -0.5)],
        },
        'rifle': {
            'color': '#444',
            'body': [(3, -1.5), (3, 1.5), (7, 1.5), (7, -1.5)],
            'barrel': [(7, -1), (7, 1), (16, 1), (16, -1)],
        },
        'shotgun': {
            'color': '#666',
            'body': [(4, -2), (4, 2), (9, 2), (9, -2)],
            'barrel': [(9, -1.5), (9, 1.5), (15, 2), (15, -2)],
        },
        'sniper': {
            'color': '#333',
            'body': [(2, -1), (2, 1), (6, 1), (6, -1)],
            'barrel': [(6, -0.8), (6, 0.8), (18, 0.8), (18, -0.8)],
        },
    }

    wdata = weapons_data.get(weapon, weapons_data['pistol'])
    color = wdata['color']

    # Create gun shape
    body_points = ' '.join([f"{x},{y}" for x, y in wdata['body']])
    barrel_points = ' '.join([f"{x},{y}" for x, y in wdata['barrel']])

    body = f'''  <g transform="translate(12, 12) rotate({angle})">
    <polygon points="{body_points}" fill="{color}"/>
    <polygon points="{barrel_points}" fill="{wdata['color']}"/>
    <circle cx="14" cy="0" r="0.8" fill="#000"/>
  </g>'''
    return body

def generate_characters():
    """Generate all character animations"""
    print("\n🎨 Generating Characters...")

    characters = ['cowboy', 'commando', 'samurai']

    for char in characters:
        print(f"  {char}:", end=" ")
        char_dir = SVG_OUTPUT_DIR / 'characters' / char
        char_dir.mkdir(parents=True, exist_ok=True)

        # Idle animation (4 frames)
        idle_dir = char_dir / 'idle'
        idle_dir.mkdir(exist_ok=True)
        for i, direction in enumerate(DIRECTIONS):
            filename = idle_dir / f"{char}_idle_{direction}.svg"
            body = create_character_idle(char)
            # Rotate character based on direction
            angle = i * 45
            svg_content = create_svg(32, 32, 32, f'  <g transform="translate(16, 16) rotate({angle})">\n{body}\n  </g>')
            filename.write_text(svg_content)
            print('.', end='', flush=True)

        # Walk animation (6 frames)
        walk_dir = char_dir / 'walk'
        walk_dir.mkdir(exist_ok=True)
        for i, direction in enumerate(DIRECTIONS):
            for frame in range(6):
                filename = walk_dir / f"{char}_walk_{direction}_frame{frame+1}.svg"
                body = create_character_walk_frame(char, frame)
                angle = i * 45
                svg_content = create_svg(32, 32, 32, f'  <g transform="translate(16, 16) rotate({angle})">\n{body}\n  </g>')
                filename.write_text(svg_content)
            print('.', end='', flush=True)

        # Aim animation (4 frames - same as idle for now)
        aim_dir = char_dir / 'aim'
        aim_dir.mkdir(exist_ok=True)
        for i, direction in enumerate(DIRECTIONS):
            filename = aim_dir / f"{char}_aim_{direction}.svg"
            body = create_character_idle(char)
            angle = i * 45
            svg_content = create_svg(32, 32, 32, f'  <g transform="translate(16, 16) rotate({angle})">\n{body}\n  </g>')
            filename.write_text(svg_content)
            print('.', end='', flush=True)

        # Hit animation (3 frames - tilted)
        hit_dir = char_dir / 'hit'
        hit_dir.mkdir(exist_ok=True)
        for i, direction in enumerate(DIRECTIONS):
            filename = hit_dir / f"{char}_hit_{direction}.svg"
            body = create_character_idle(char)
            angle = i * 45
            tilt = 15 if i % 2 == 0 else -15  # Alternate tilt
            svg_content = create_svg(32, 32, 32, f'  <g transform="translate(16, 16) rotate({angle}) rotate({tilt})">\n{body}\n  </g>')
            filename.write_text(svg_content)
            print('.', end='', flush=True)

        # Death animation (6 frames - falling)
        death_dir = char_dir / 'death'
        death_dir.mkdir(exist_ok=True)
        for i, direction in enumerate(DIRECTIONS):
            filename = death_dir / f"{char}_death_{direction}.svg"
            body = create_character_idle(char)
            angle = i * 45
            # Progressive rotation for falling animation
            for frame in range(6):
                rot = (frame / 6) * 90  # 0° to 90° over 6 frames
                if frame == 5:
                    # Final frame: disappeared
                    svg_content = create_svg(32, 32, 32, '<!-- Dead -->')
                else:
                    svg_content = create_svg(32, 32, 32, f'  <g transform="translate(16, 16) rotate({angle}) rotate({rot})">\n{body}\n  </g>')
                filename_frame = death_dir / f"{char}_death_{direction}.svg"
                if frame == 0:
                    filename_frame.write_text(svg_content)
                print('.', end='', flush=True)

        print(" ✓")

def generate_weapons():
    """Generate all weapons (8 directions)"""
    print("\n⚔️  Generating Weapons...")

    weapons = ['pistol', 'rifle', 'shotgun', 'sniper']

    for weapon in weapons:
        print(f"  {weapon}:", end=" ")
        weapon_dir = SVG_OUTPUT_DIR / 'weapons' / weapon
        weapon_dir.mkdir(parents=True, exist_ok=True)

        for direction_idx, direction in enumerate(DIRECTIONS):
            filename = weapon_dir / f"{weapon}_{direction}.svg"
            body = create_weapon(weapon, direction_idx)
            svg_content = create_svg(24, 24, 24, body)
            filename.write_text(svg_content)
            print(direction, end='', flush=True)

        print(" ✓")

def main():
    print("🚀 Default Asset Generator v1.0")
    print(f"Output: {SVG_OUTPUT_DIR}")

    # Create root directory
    SVG_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # Generate assets
    generate_characters()
    generate_weapons()

    print("\n✅ Default assets generated!")
    print(f"\n📁 Created SVG files at: {SVG_OUTPUT_DIR}")
    print("\n📖 Next steps:")
    print("  1. Review generated SVG files")
    print("  2. Customize if desired (colors, shapes, etc.)")
    print("  3. Run: python scripts/generate_sprites.py")
    print("  4. Start the game and test rendering!")

if __name__ == '__main__':
    main()
