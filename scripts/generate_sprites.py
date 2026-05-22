#!/usr/bin/env python3
# =============================================================
# Sprite Generator: SVG → PNG Spritesheet
#
# Converts individual SVG files to PNG spritesheet for the game.
# Supports characters (multiple animations) and weapons (8 directions).
# =============================================================

import os
import sys
from pathlib import Path
from PIL import Image
import json

# Try to import cairosvg, if not available give helpful message
try:
    import cairosvg
except ImportError:
    print("Error: cairosvg not installed")
    print("Install it with: pip install cairosvg pillow")
    sys.exit(1)

# Configuration
SVG_INPUT_DIR = Path(__file__).parent.parent / 'assets' / 'svg'
PNG_OUTPUT_DIR = Path(__file__).parent.parent / 'public' / 'sprites'
DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']

# Character animation types and frame counts
CHARACTER_ANIMATIONS = {
    'idle': 4,
    'walk': 6,
    'aim': 4,
    'hit': 3,
    'death': 6,
}

WEAPON_FRAMES = 8  # 8 directions

# Canvas sizes
CHAR_SIZE = 32
WEAPON_SIZE = 24
EFFECT_SIZES = {
    'muzzle_flash': 16,
    'blood_splat': 32,
    'explosion': 48,
}

def svg_to_png(svg_path, png_path, width=32, height=32):
    """Convert single SVG to PNG"""
    try:
        cairosvg.svg2png(
            url=str(svg_path),
            write_to=str(png_path),
            output_width=width,
            output_height=height
        )
        return True
    except Exception as e:
        print(f"  ❌ Failed to convert {svg_path}: {e}")
        return False

def generate_character_spritesheet(character_name):
    """
    Generate spritesheet for a character.

    Expected SVG structure:
    assets/svg/characters/{character}/
    ├── idle/
    │   ├── {character}_idle_n.svg
    │   ├── {character}_idle_ne.svg
    │   └── ... (8 directions)
    ├── walk/
    ├── aim/
    ├── hit/
    └── death/
    """
    char_dir = SVG_INPUT_DIR / 'characters' / character_name
    if not char_dir.exists():
        print(f"⚠️  Character dir not found: {char_dir}")
        return False

    print(f"\n🎨 Generating {character_name}...")

    # Create output dir
    output_dir = PNG_OUTPUT_DIR / 'characters'
    output_dir.mkdir(parents=True, exist_ok=True)

    # Collect all PNG frames
    all_frames = []
    frame_info = {'character': character_name, 'animations': {}}

    for anim_type, frame_count in CHARACTER_ANIMATIONS.items():
        anim_dir = char_dir / anim_type
        if not anim_dir.exists():
            print(f"  ⚠️  Animation dir not found: {anim_dir}")
            continue

        print(f"  {anim_type}:", end=" ")

        frame_info['animations'][anim_type] = {
            'startFrame': len(all_frames),
            'frameCount': frame_count * len(DIRECTIONS),  # frame_count per direction
            'fps': CHARACTER_ANIMATIONS.get(anim_type, {}).get('fps', 10)
        }

        for direction in DIRECTIONS:
            for frame_num in range(1, frame_count + 1):
                # Try multiple naming conventions
                svg_candidates = [
                    anim_dir / f"{character_name}_{anim_type}_{direction}_frame{frame_num}.svg",
                    anim_dir / f"{character_name}_{anim_type}_{direction}.svg",  # Single file per direction
                ]

                svg_file = None
                for candidate in svg_candidates:
                    if candidate.exists():
                        svg_file = candidate
                        break

                if not svg_file:
                    print(f"\n    ⚠️  SVG not found for {anim_type}/{direction}/frame{frame_num}")
                    # Create placeholder
                    temp_png = Image.new('RGBA', (CHAR_SIZE, CHAR_SIZE), (0, 0, 0, 0))
                else:
                    # Convert SVG to temporary PNG
                    temp_png_path = output_dir / f"_temp_{character_name}_{anim_type}_{direction}_{frame_num}.png"
                    if svg_to_png(svg_file, temp_png_path, CHAR_SIZE, CHAR_SIZE):
                        temp_png = Image.open(temp_png_path)
                    else:
                        temp_png = Image.new('RGBA', (CHAR_SIZE, CHAR_SIZE), (0, 0, 0, 0))

                all_frames.append(temp_png)

        print(f"{frame_count * len(DIRECTIONS)} frames ✓")

    if not all_frames:
        print(f"  ❌ No frames generated for {character_name}")
        return False

    # Create spritesheet: 8 columns (directions) × (anim frames)
    cols = len(DIRECTIONS)
    rows = len(all_frames) // cols
    if len(all_frames) % cols != 0:
        rows += 1

    spritesheet = Image.new('RGBA', (cols * CHAR_SIZE, rows * CHAR_SIZE), (0, 0, 0, 0))

    for idx, frame in enumerate(all_frames):
        row = idx // cols
        col = idx % cols
        spritesheet.paste(frame, (col * CHAR_SIZE, row * CHAR_SIZE))

    # Save spritesheet
    output_path = output_dir / f"{character_name}.png"
    spritesheet.save(output_path)
    print(f"  💾 Saved: {output_path}")

    # Clean up temp files
    for temp_file in output_dir.glob(f"_temp_{character_name}_*.png"):
        temp_file.unlink()

    return True

def generate_weapon_spritesheet(weapon_name):
    """
    Generate spritesheet for a weapon (8 directions).

    Expected SVG structure:
    assets/svg/weapons/{weapon}/
    ├── {weapon}_n.svg
    ├── {weapon}_ne.svg
    └── ... (8 directions)
    """
    weapon_dir = SVG_INPUT_DIR / 'weapons' / weapon_name
    if not weapon_dir.exists():
        print(f"⚠️  Weapon dir not found: {weapon_dir}")
        return False

    print(f"\n⚔️  Generating {weapon_name}...")

    # Create output dir
    output_dir = PNG_OUTPUT_DIR / 'weapons'
    output_dir.mkdir(parents=True, exist_ok=True)

    # Load frames (8 directions)
    frames = []
    print(f"  directions:", end=" ")

    for direction in DIRECTIONS:
        svg_file = weapon_dir / f"{weapon_name}_{direction}.svg"

        if not svg_file.exists():
            print(f"\n    ⚠️  SVG not found: {svg_file}")
            # Create placeholder
            frame = Image.new('RGBA', (WEAPON_SIZE, WEAPON_SIZE), (0, 0, 0, 0))
        else:
            temp_png_path = output_dir / f"_temp_{weapon_name}_{direction}.png"
            if svg_to_png(svg_file, temp_png_path, WEAPON_SIZE, WEAPON_SIZE):
                frame = Image.open(temp_png_path)
            else:
                frame = Image.new('RGBA', (WEAPON_SIZE, WEAPON_SIZE), (0, 0, 0, 0))

        frames.append(frame)
        print(direction, end=" ")

    print("✓")

    if not frames:
        print(f"  ❌ No frames generated for {weapon_name}")
        return False

    # Create spritesheet: 8 frames horizontally
    spritesheet = Image.new('RGBA', (WEAPON_SIZE * 8, WEAPON_SIZE), (0, 0, 0, 0))
    for idx, frame in enumerate(frames):
        spritesheet.paste(frame, (idx * WEAPON_SIZE, 0))

    # Save spritesheet
    output_path = output_dir / f"{weapon_name}.png"
    spritesheet.save(output_path)
    print(f"  💾 Saved: {output_path}")

    # Clean up temp files
    for temp_file in output_dir.glob(f"_temp_{weapon_name}_*.png"):
        temp_file.unlink()

    return True

def main():
    print("🚀 Sprite Generator v1.0")
    print(f"Input:  {SVG_INPUT_DIR}")
    print(f"Output: {PNG_OUTPUT_DIR}")

    if not SVG_INPUT_DIR.exists():
        print(f"\n❌ SVG directory not found: {SVG_INPUT_DIR}")
        print("Create it and add SVG files, then run this script again.")
        return 1

    # Discover characters
    characters_dir = SVG_INPUT_DIR / 'characters'
    if characters_dir.exists():
        characters = [d.name for d in characters_dir.iterdir() if d.is_dir()]
        print(f"\n📦 Found characters: {', '.join(characters)}")
        for char in characters:
            generate_character_spritesheet(char)
    else:
        print(f"\n⚠️  Characters dir not found: {characters_dir}")

    # Discover weapons
    weapons_dir = SVG_INPUT_DIR / 'weapons'
    if weapons_dir.exists():
        weapons = [d.name for d in weapons_dir.iterdir() if d.is_dir()]
        print(f"\n📦 Found weapons: {', '.join(weapons)}")
        for weapon in weapons:
            generate_weapon_spritesheet(weapon)
    else:
        print(f"\n⚠️  Weapons dir not found: {weapons_dir}")

    print("\n✅ Sprite generation complete!")
    print(f"PNG files saved to: {PNG_OUTPUT_DIR}")
    return 0

if __name__ == '__main__':
    sys.exit(main())
