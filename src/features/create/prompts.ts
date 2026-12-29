// 그림 AI에 보내는 지시문. 모델이 영어를 더 잘 따르므로 영어로 쓴다.

export type DrawStyle = "dots" | "illustration";

export function characterPrompt(background: string, note: string, style: DrawStyle = "dots"): string {
  const look = style === "illustration"
    ? "Full-body 2D character illustration of the exact same character shown in the reference images, drawn with clean smooth line art, soft cel shading and rich natural colors, with no pixelation."
    : "Full-body 2D game sprite of the exact same character shown in the reference images, redrawn as clean 16-bit pixel art with crisp square pixels, a bold dark outline and a limited color palette.";
  return [
    look,
    "Keep the recognizable face, hairstyle, colors, outfit and distinctive features. Cute proportions with a slightly large head.",
    "Side view facing right, standing still in a neutral pose, the whole body visible from head to feet, centered with empty margin around it.",
    `Flat solid ${background} background filling the whole image. Only one character. No shadow, no ground, no text, no frame.`,
    note.trim() && `Additional request: ${note.trim()}`,
  ].filter(Boolean).join(" ");
}

/** 걷기의 핵심 자세 두 장. 사이 자세는 서 있는 그림으로 채운다. */
export const STEPS = [
  "the leg nearest the viewer stretched far forward with its heel touching down, the other leg stretched far back, the arms swinging the opposite way",
  "the leg nearest the viewer stretched far back pushing off its toes, the other leg stretched far forward, the arms swinging the opposite way",
];

export function stepPrompt(background: string, pose: string, style: DrawStyle = "dots"): string {
  const keep = style === "illustration"
    ? "Edit the illustration in the reference image. Keep exactly the same character, face, colors, outfit, size, line art and smooth illustration style, with no pixelation."
    : "Edit the pixel art sprite in the reference image. Keep exactly the same character, face, colors, outfit, size, outline and pixel art style.";
  return [
    keep,
    `Change only the pose: side view facing right, captured in the middle of a walking stride, ${pose}.`,
    `Whole body visible, centered. Flat solid ${background} background filling the whole image. Only one character. No shadow, no ground, no text.`,
  ].join(" ");
}
