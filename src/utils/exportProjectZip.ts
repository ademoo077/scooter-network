export async function downloadProjectSourceZip(): Promise<number> {
  const [{ default: JSZip }, { projectFiles }] = await Promise.all([
    import('jszip'),
    import('virtual:project-archive'),
  ]);

  const entries = Object.entries(projectFiles);
  if (entries.length === 0) {
    throw new Error('Aucun fichier source trouvé dans le manifeste.');
  }

  const zip = new JSZip();
  const rootFolder = zip.folder('wilaya-alger-synthese-environnementale');
  if (!rootFolder) {
    throw new Error("Impossible d'initialiser le dossier racine de l'archive.");
  }

  for (const [relativePath, content] of entries) {
    rootFolder.file(relativePath, content);
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'wilaya-alger-synthese-environnementale.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return entries.length;
}
