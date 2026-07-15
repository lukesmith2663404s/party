export async function loadTheme(themeId) {
  const base = `${import.meta.env.BASE_URL}themes/${themeId}`;
  const [theme, board] = await Promise.all([fetch(`${base}/theme.json`), fetch(`${base}/board.json`)]);
  if (!theme.ok || !board.ok) throw new Error('The selected theme could not be loaded.');
  return { ...(await theme.json()), board: await board.json() };
}
