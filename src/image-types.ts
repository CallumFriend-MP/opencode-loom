// Formats a desktop webview can render in an <img>. SVG is text to git, so it only previews on request.
const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  apng: "image/apng",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
}

const extension = (path: string) => {
  const name = path.slice(path.lastIndexOf("/") + 1)
  const dot = name.lastIndexOf(".")
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ""
}

export const imageMime = (path: string): string | undefined => IMAGE_MIME[extension(path)]
export const isSvgPath = (path: string) => extension(path) === "svg"
export const isRasterImagePath = (path: string) => !!imageMime(path) && !isSvgPath(path)
