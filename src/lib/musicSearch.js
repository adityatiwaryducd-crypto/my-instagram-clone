export async function searchOnlineSongs(query) {
  const clean = query.trim();
  if (!clean) return [];

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    clean
  )}&media=music&entity=song&limit=15`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Could not search songs right now.');
  }

  const json = await response.json();
  return (json.results || [])
    .filter((item) => Boolean(item.previewUrl))
    .map((item) => ({
      id: String(item.trackId),
      title: item.trackName,
      artist: item.artistName,
      cover:
        item.artworkUrl100?.replace('100x100', '200x200') ||
        item.artworkUrl100 ||
        '',
      previewUrl: item.previewUrl,
      durationSec: 30,
    }));
}
