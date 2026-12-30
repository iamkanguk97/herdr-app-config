// No herdr import: tests run this file under plain Node.
// mods/todo-button/shown.js is the same file: a mod folder is installed on its own and cannot import from another.

export function isShown(tree, id) {
  const shows = (node) => {
    if (!node || typeof node !== "object" || node.hidden === true) return false;
    return node.id === id || (Array.isArray(node.children) && node.children.some(shows));
  };
  return shows(tree);
}
