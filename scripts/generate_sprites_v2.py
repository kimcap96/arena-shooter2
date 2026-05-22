#!/usr/bin/env python3
# =============================================================
# Sprite Generator v2 - Updated for new SVG structure
# Converts SVG files to PNG spritesheets
# Supports: cowboy, agent, samurai (characters)
#           pistol, rifle, katana (weapons)
# =============================================================

import os
import sys
from pathlib import Path
from PIL import Image
import math

try:
    import cairosvg
except ImportError:
    print("Error: cairosvg not installed")
    print("Install: pip install cairosvg pillow")
    sys.exit(1)

SVG_INPUT_DIR = Path(__file__).parent.parent / 'assets' / 'svg'
PNG_OUTPUT_DIR = Path(__file__).parent.parent / 'public' / 'sprites'

DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
CHARACTERS = ['cowboy', 'agent', 'samurai']
WEAPONS = ['pistol', 'rifle', 'katana']

CHAR_SIZE = 32
WEAPON_SIZE = 24

def svg_to_png(svg_path, png_path, width=32, height=32):
    """Convert SVG to PNG"""
    try:
        cairosvg.svg2png(
            url=str(svg_path),
            write_to=str(png_path),
            output_width=width,
            output_height=height
        )
        return True
    except Exception as e:
        print(f"  ❌ {svg_path.name}: {e}")
        return False

def generate_character_spritesheet(char_name):
    """Generate character spritesheet (idle + walk)"""
    char_dir = SVG_INPUT_DIR / 'characters' / char_name
    if not char_dir.exists():
        print(f"⚠️  {char_name}: directory not found")
        return False

    print(f"\n🎨 {char_name}:", end=" ")
    output_dir = PNG_OUTPUT_DIR / 'characters'
    output_dir.mkdir(parents=True, exist_ok=True)

    all_frames = []

    # Animation sequence: idle (4) + walk (6)
    animations = [
        ('idle', 4),
        ('walk', 6),
    ]

    for anim_name, frame_count in animations:
        anim_dir = char_dir / anim_name
        if not anim_dir.exists():
            print(f"\n  ⚠️  {anim_name} not found")
            continue

        # Process each frame
        for frame_num in range(1, frame_count + 1):
            svg_file = anim_dir / f"{frame_num:02d}.svg"

            if not svg_file.exists():
                print(f"\n  ⚠️  {svg_file.name} missing")
                temp_png = Image.new('RGBA', (CHAR_SIZE, CHAR_SIZE), (0, 0, 0, 0))
            else:
                temp_png_path = output_dir / f"_temp_{char_name}_{anim_name}_{frame_num}.png"
                if svg_to_png(svg_file, temp_png_path, CHAR_SIZE, CHAR_SIZE):
                    temp_png = Image.open(temp_png_path)
                else:
                    temp_png = Image.new('RGBA', (CHAR_SIZE, CHAR_SIZE), (0, 0, 0, 0))

            all_frames.append(temp_png)
            print('.', end='', flush=True)

    if not all_frames:
        print("❌ No frames")
        return False

    # Create spritesheet: 8 columns (for potential 8-directional support)
    cols = 8
    rows = math.ceil(len(all_frames) / cols)
    spritesheet = Image.new('RGBA', (cols * CHAR_SIZE, rows * CHAR_SIZE), (0, 0, 0, 0))

    for idx, frame in enumerate(all_frames):
        row = idx // cols
        col = idx % cols
        spritesheet.paste(frame, (col * CHAR_SIZE, row * CHAR_SIZE))

    output_path = output_dir / f"{char_name}.png"
    spritesheet.save(output_path)
    print(f" ✓ ({len(all_frames)} frames)")

    # Cleanup
    for temp_file in output_dir.glob(f"_temp_{char_name}_*.png"):
        temp_file.unlink()

    return True

def generate_weapon_spritesheet(weapon_name):
    """Generate weapon spritesheet (8 action frames)"""
    weapon_dir = SVG_INPUT_DIR / 'weapons' / weapon_name
    if not weapon_dir.exists():
        print(f"⚠️  {weapon_name}: directory not found")
        return False

    print(f"⚔️  {weapon_name}:", end=" ")
    output_dir = PNG_OUTPUT_DIR / 'weapons'
    output_dir.mkdir(parents=True, exist_ok=True)

    frames = []

    # Load 8 action frames
    for frame_num in range(1, 9):
        svg_file = weapon_dir / f"{frame_num:02d}.svg"

        if not svg_file.exists():
            print(f"\n  ⚠️  frame {frame_num:02d} missing")
            frame = Image.new('RGBA', (WEAPON_SIZE, WEAPON_SIZE), (0, 0, 0, 0))
        else:
            temp_png_path = output_dir / f"_temp_{weapon_name}_{frame_num}.png"
            if svg_to_png(svg_file, temp_png_path, WEAPON_SIZE, WEAPON_SIZE):
                frame = Image.open(temp_png_path)
            else:
                frame = Image.new('RGBA', (WEAPON_SIZE, WEAPON_SIZE), (0, 0, 0, 0))

        frames.append(frame)
        print(f"{frame_num}", end=" ", flush=True)

    if not frames:
        print("❌")
        return False

    # Create spritesheet: 8 frames horizontally
    spritesheet = Image.new('RGBA', (WEAPON_SIZE * 8, WEAPON_SIZE), (0, 0, 0, 0))
    for idx, frame in enumerate(frames):
        spritesheet.paste(frame, (idx * WEAPON_SIZE, 0))

    output_path = output_dir / f"{weapon_name}.png"
    spritesheet.save(output_path)
    print("✓")

    # Cleanup
    for temp_file in output_dir.glob(f"_temp_{weapon_name}_*.png"):
        temp_file.unlink()

    return True

def main():
    print("🚀 Sprite Generator v2.0")
    print(f"Input:  {SVG_INPUT_DIR}")
    print(f"Output: {PNG_OUTPUT_DIR}\n")

    if not SVG_INPUT_DIR.exists():
        print(f"❌ SVG directory not found: {SVG_INPUT_DIR}")
        return 1

    # Generate characters
    print("📦 CHARACTERS")
    for char in CHARACTERS:
        generate_character_spritesheet(char)

    # Generate weapons
    print("\n📦 WEAPONS")
    for weapon in WEAPONS:
        generate_weapon_spritesheet(weapon)

    print("\n✅ Sprite generation complete!")
    print(f"📁 Output: {PNG_OUTPUT_DIR}")
    return 0

if __name__ == '__main__':
    sys.exit(main())
