/**
 * Icon Generator for ALPHA System
 * Generates PNG icons from SVG for Electron packaging
 *
 * Usage: node generate-icons.js
 * Requires: sharp (npm install sharp --save-dev)
 *
 * If sharp is not available, manually prepare:
 *   - icon.png (512x512)
 *   - icon.ico (256x256, Windows)
 *   - tray-icon.png (16x16 or 32x32)
 */

const fs = require('fs');
const path = require('path');

async function generateIcons() {
  try {
    const sharp = require('sharp');
    const svgBuffer = fs.readFileSync(path.join(__dirname, 'icon.svg'));

    // Main icon 512x512
    await sharp(svgBuffer).resize(512, 512).png().toFile(path.join(__dirname, 'icon.png'));
    console.log('✅ icon.png (512x512)');

    // Windows ICO (256x256 PNG — electron-builder converts to ICO)
    await sharp(svgBuffer).resize(256, 256).png().toFile(path.join(__dirname, 'icon-256.png'));
    console.log('✅ icon-256.png (256x256)');

    // Tray icon
    await sharp(svgBuffer).resize(32, 32).png().toFile(path.join(__dirname, 'tray-icon.png'));
    console.log('✅ tray-icon.png (32x32)');

    // macOS iconset sizes
    for (const size of [16, 32, 64, 128, 256, 512, 1024]) {
      await sharp(svgBuffer)
        .resize(size, size)
        .png()
        .toFile(path.join(__dirname, `icon-${size}.png`));
    }
    console.log('✅ All icon sizes generated');
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      console.log('⚠️  sharp not installed. Creating placeholder icons...');
      // Create a simple 1x1 pixel PNG as placeholder
      // In production, provide real icons manually
      const placeholderPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      );
      fs.writeFileSync(path.join(__dirname, 'icon.png'), placeholderPng);
      fs.writeFileSync(path.join(__dirname, 'tray-icon.png'), placeholderPng);
      console.log('⚠️  Placeholder icons created. Replace with real assets before release.');
    } else {
      throw err;
    }
  }
}

generateIcons().catch(console.error);
