// Draws shapes from smooth-lulu.mjs as an SVG string (320 x 320 units). Used by smooth.html for the
// preview and by 3d/lulu-3d.html to paint the face and body markings onto the 3D model.
// Feather is drawn as a Gaussian blur, which is close to Rive's feather but not identical.

export const rgba = c => `rgba(${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${parseInt(c.slice(7, 9), 16)},${(parseInt(c.slice(1, 3), 16) / 255).toFixed(3)})`;

const pathD = cmds => cmds.map(c => c.commandType === 'moveTo' ? `M${c.x} ${c.y}` : c.commandType === 'lineTo' ? `L${c.x} ${c.y}`
  : c.commandType === 'cubicTo' ? `C${c.control1X} ${c.control1Y} ${c.control2X} ${c.control2Y} ${c.endX} ${c.endY}` : 'Z').join('');
const stopTags = stops => stops.map(s => `<stop offset="${s.position}%" stop-color="${rgba(s.color)}"/>`).join('');

export const shapesToSvg = (shapes, { size = 320, background = null, pixels = null } = {}) => {
  const defs = [], body = [];
  shapes.forEach((s, i) => {
    const paint = s.paints[0];
    let fill = rgba(paint.color ?? '#ff000000'), filter = '';
    if (paint.gradient) {
      const g = paint.gradient;
      defs.push(g.type === 'radial'
        ? `<radialGradient id="g${i}" gradientUnits="userSpaceOnUse" cx="${g.startX}" cy="${g.startY}" r="${Math.hypot(g.endX - g.startX, g.endY - g.startY)}">${stopTags(g.stops)}</radialGradient>`
        : `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${g.startX}" y1="${g.startY}" x2="${g.endX}" y2="${g.endY}">${stopTags(g.stops)}</linearGradient>`);
      fill = `url(#g${i})`;
    }
    if (paint.feather) {
      defs.push(`<filter id="f${i}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${paint.feather.strength / 2.5}"/></filter>`);
      filter = ` filter="url(#f${i})"`;
    }
    body.push(`<path d="${s.paths.map(p => pathD(p.commands)).join('')}" fill="${fill}"${filter}><title>${s.name}</title></path>`);
  });
  const dims = pixels ? ` width="${pixels}" height="${pixels}"` : '';
  const bg = background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"${dims}><defs>${defs.join('')}</defs>${bg}${body.join('')}</svg>`;
};
