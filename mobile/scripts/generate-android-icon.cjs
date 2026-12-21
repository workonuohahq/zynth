const path = require("node:path");
const sharp = require("sharp");

const source = path.join(__dirname, "../assets/zynth-android-foreground.svg");
const output = path.join(__dirname, "../assets/zynth-android-foreground.png");

sharp(source)
  .resize(1024, 1024, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 }
  })
  .png()
  .toFile(output)
  .then(({ width, height }) => {
    console.log(`Generated ZYNTH Android launcher icon (${width}x${height}).`);
  })
  .catch((error) => {
    console.error("Unable to generate the ZYNTH Android launcher icon.", error);
    process.exitCode = 1;
  });
