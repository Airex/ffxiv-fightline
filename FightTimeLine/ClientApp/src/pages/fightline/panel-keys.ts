/**
 * Where an arrow key, Home or End leads in a list of `count` commands, from the one at `current`
 * (-1 when none has the focus). Null when the key is not one of these or leads nowhere.
 */
export function nextIndex(count: number, current: number, key: string): number | null {
  if (count <= 0) {
    return null;
  }
  switch (key) {
    case "ArrowDown":
      return current < 0 ? 0 : current + 1 < count ? current + 1 : null;
    case "ArrowUp":
      return current < 0 ? count - 1 : current > 0 ? current - 1 : null;
    case "Home":
      return current === 0 ? null : 0;
    case "End":
      return current === count - 1 ? null : count - 1;
    default:
      return null;
  }
}

/**
 * Moves the focus between the commands of a panel as the key says. The key is taken from the
 * page when it is one of the list's keys, also at an end of the list.
 */
export function moveInList(panel: HTMLElement | undefined, event: KeyboardEvent, selector = "[data-command]"): void {
  if (!panel || event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    return;
  }
  event.preventDefault();
  const commands = Array.from(panel.querySelectorAll<HTMLElement>(selector));
  const next = nextIndex(commands.length, commands.indexOf(document.activeElement as HTMLElement), event.key);
  if (next !== null) {
    commands[next].focus();
  }
}
