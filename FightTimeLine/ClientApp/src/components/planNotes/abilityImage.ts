/** The icon of an ability before its name in notes; its name says what it is. */
export function abilityImage(icon: string): HTMLImageElement {
  const image = document.createElement("img");
  image.className = "notes-ability";
  image.alt = "";
  image.draggable = false;
  image.src = icon;
  return image;
}
