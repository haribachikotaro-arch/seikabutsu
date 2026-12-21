import sanitizeHtml from "sanitize-html";

/** Content that already looks like authored HTML (otherwise it is Markdown). */
export const RICH_HTML_PATTERN =
  /<(p|h[1-5]|figure|img|ul|ol|blockquote|strong|em|br)\b/i;

/**
 * Shared allowlist for article/work bodies. Used when saving (API route),
 * when rendering (site) and when loading into the editor, so all three agree.
 */
export const richHtmlOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "ul",
    "ol",
    "li",
    "a",
    "blockquote",
    "pre",
    "code",
    "figure",
    "img",
    "figcaption",
    "hr",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    img: ["src", "alt", "width", "height"],
    figure: ["style"],
  },
  // sanitize-html matches CSS property names, so the key must be "text-align".
  allowedStyles: { figure: { "text-align": [/^(left|center|right)$/] } },
  allowedSchemes: ["https", "http", "mailto"],
  allowedSchemesByTag: { img: ["https"] },
  allowProtocolRelative: false,
  transformTags: {
    // Links may only open a new tab, and always without opener/referrer, so a
    // linked page cannot navigate this tab (reverse tabnabbing).
    a: (tagName, attribs) => {
      const next: Record<string, string> = { rel: "noopener noreferrer" };
      if (attribs.href) next.href = attribs.href;
      if (attribs.target === "_blank") next.target = "_blank";
      return { tagName, attribs: next };
    },
  },
};

export function sanitizeRichHtml(html: string) {
  return sanitizeHtml(html, richHtmlOptions);
}
