/** Loads a theme entirely from data, so game code stays theme-agnostic. */
export async function loadTheme(themeId) {
  const base = `/themes/${themeId}`;
  const [theme, board] = await Promise.all([
    fetch(`${base}/theme.json`).then(requireOk).then((response) => response.json()),
    fetch(`${base}/board.json`).then(requireOk).then((response) => response.json()),
  ]);
  return { ...theme, board };
}

function requireOk(response) {
  if (!response.ok) throw new Error(`Unable to load theme (${response.status}).`);
  return response;
}
