/** Resize a profile photo without cropping its composition or keeping EXIF data. */
export async function prepareTeamAvatar(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error('Choisis une image JPG, PNG ou WebP de 10 Mo maximum.');
  }
  const image = await createImageBitmap(file).catch(() => { throw new Error('Impossible de lire cette image.'); });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 384 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Impossible de préparer cette image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.83, 0.72, 0.6]) {
      const result = canvas.toDataURL('image/webp', quality);
      if (result.length <= 120 * 1024 && /^data:image\/(webp|png);base64,/.test(result)) return result;
    }
    throw new Error('La photo reste trop volumineuse. Essaie une image plus petite.');
  } finally { image.close(); }
}
