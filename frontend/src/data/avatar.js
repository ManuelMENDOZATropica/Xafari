// Las caras vienen alineadas en sus imágenes (pañoleta en x=375, y=602 del lienzo 750×900),
// así que no llevan ajuste por cara. Si se agrega una cara nueva, alinéala igual en la imagen.
export const FACE_OFFSETS = {};

export function getFaceStyle(faceIdx, isChild) {
  const offset = FACE_OFFSETS[faceIdx + 1] || { x: 0, y: 0 };
  
  let baseTranslateX = 0;
  let baseTranslateY = 0;
  let baseScale = 1;
  
  if (isChild) {
    baseTranslateY = -5;
    baseScale = 0.5;
  } else {
    baseTranslateX = 5;
    baseTranslateY = -20;
    baseScale = 0.7;
  }
  
  const transform = `translate(${baseTranslateX}%, ${baseTranslateY}%) scale(${baseScale}) translate(${offset.x}%, ${offset.y}%)`;
  
  return {
    transform,
    transformOrigin: "center center",
  };
}
