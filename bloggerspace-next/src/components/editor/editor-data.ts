// Lists behind the menus of the editor.

export const CODE_LANGUAGES = [
  { value: "plaintext",   label: "Plain text" },
  { value: "javascript",  label: "JavaScript" },
  { value: "typescript",  label: "TypeScript" },
  { value: "jsx",         label: "JSX" },
  { value: "tsx",         label: "TSX" },
  { value: "html",        label: "HTML" },
  { value: "css",         label: "CSS" },
  { value: "python",      label: "Python" },
  { value: "java",        label: "Java" },
  { value: "c",           label: "C" },
  { value: "cpp",         label: "C++" },
  { value: "csharp",      label: "C#" },
  { value: "go",          label: "Go" },
  { value: "rust",        label: "Rust" },
  { value: "php",         label: "PHP" },
  { value: "ruby",        label: "Ruby" },
  { value: "swift",       label: "Swift" },
  { value: "kotlin",      label: "Kotlin" },
  { value: "sql",         label: "SQL" },
  { value: "bash",        label: "Bash / Shell" },
  { value: "json",        label: "JSON" },
  { value: "yaml",        label: "YAML" },
  { value: "markdown",    label: "Markdown" },
  { value: "xml",         label: "XML" },
  { value: "dockerfile",  label: "Dockerfile" },
];

export const SPECIAL_CHARS = [
  { group: "Symbols",    chars: ["©", "®", "™", "§", "¶", "†", "‡", "•", "·", "…", "‣", "‰", "№"] },
  { group: "Quotes",     chars: ["“", "”", "‘", "’", "«", "»", "‹", "›", "„", "‟"] },
  { group: "Math",       chars: ["±", "×", "÷", "≠", "≤", "≥", "≈", "∞", "√", "∑", "∫", "π", "°", "′", "″"] },
  { group: "Arrows",     chars: ["→", "←", "↑", "↓", "↔", "↕", "⇒", "⇐", "⟹", "⟺", "↗", "↘", "↙", "↖"] },
  { group: "Greek",      chars: ["α", "β", "γ", "δ", "ε", "ζ", "η", "θ", "λ", "μ", "ν", "ξ", "π", "σ", "φ", "ψ", "ω"] },
  { group: "Currency",   chars: ["€", "£", "¥", "₹", "₩", "₿", "¢", "₺", "₦"] },
];

export const EMOJIS = [
  { group: "Smileys", emojis: ["😀","😃","😄","😁","😆","😅","🤣","😂","🙂","🙃","😉","😊","😇","🥰","😍","🤩","😘","😗","☺️","😚","😙","🥲","😋","😛","😜","🤪","😝","🤑","🤗","🤭","🤫","🤔","🤐","🤨","😐","😑","😶","😏","😒","🙄","😬","🤥","😌","😔","😪","🤤","😴","😷","🤒","🤕","🤢","🤮","🤧","🥵","🥶","🥴","😵","🤯","🤠","🥳","😎","🤓","🧐"] },
  { group: "People",   emojis: ["👋","🤚","🖐️","✋","🖖","👌","🤌","🤏","✌️","🤞","🤟","🤘","🤙","👈","👉","👆","👇","☝️","👍","👎","✊","👊","🤛","🤜","👏","🙌","👐","🤲","🤝","🙏","💪","🦾","✍️","💅","🤳","💃","🕺","👶","🧒","👦","👧","🧑","👱","👨","👩","🧓","👴","👵"] },
  { group: "Nature",   emojis: ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🙈","🙉","🙊","🐔","🐧","🐦","🐤","🦆","🦅","🦉","🦇","🐺","🐗","🐴","🦄","🐝","🐛","🦋","🐌","🐞","🐜","🌸","🌺","🌻","🌹","🌷","🌱","🌿","🍀","🍃","🍂","🍁","🌾","🌵","🌴","🌳","🌲","🍄","🌊","🌈","☀️","🌙","⭐","❄️","🔥","💧","🌍"] },
  { group: "Food",     emojis: ["🍎","🍊","🍋","🍇","🍓","🫐","🍒","🍑","🥭","🍍","🥥","🥝","🍅","🍆","🥑","🥦","🥬","🥒","🌶️","🧄","🧅","🥔","🍠","🥐","🥖","🍞","🥨","🧀","🥚","🍳","🥞","🧇","🥓","🥩","🍗","🍖","🌭","🍔","🍟","🍕","🌮","🌯","🍱","🍜","🍝","🍣","🍤","🦐","🦀","🍦","🍧","🍨","🍩","🍪","🎂","🍰","🧁","🍫","🍬","🍭","☕","🍵","🧃","🥤","🧋","🍺","🍻","🥂","🍾"] },
  { group: "Travel",   emojis: ["🚗","🚕","🚙","🚌","🏎️","🚓","🚑","🚒","🚐","🛻","🚚","🚛","🚜","🏍️","🛵","🚲","🛴","🚁","✈️","🚀","🛸","⛵","🚢","🗺️","🧭","🏔️","⛰️","🌋","🏕️","🏖️","🏜️","🏝️","🏙️","🌆","🌇","🌉","🗽","🗼","🏰","🏯","⛩️","🕋","⛪","🏠","🏡","🏢","🏥","🏦","🏨","🏪","🏫","🏭","🏬","🏮"] },
  { group: "Objects",  emojis: ["⌚","📱","💻","⌨️","🖥️","🖨️","🖱️","💾","💿","📷","📸","📹","🎥","📞","☎️","📟","📺","📻","🎙️","🧭","⏱️","⏰","🕰️","⌛","⏳","📡","🔋","🔌","💡","🔦","🕯️","💰","💳","💎","⚙️","🔧","🔨","🪛","⛏️","🔩","🧲","🔫","💣","🔪","🛡️","🚪","🛏️","🛁","🧴","🧹","🧺","🧻","🧼","🛒","🧰","📦","📝","✏️","🖊️","📌","📍","✂️","🔏","🔐","🔒","🔓","🔑","🗝️","🔗","💬","💭","🗯️","💤"] },
  { group: "Symbols",  emojis: ["❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","💔","❣️","💕","💞","💓","💗","💖","💘","💝","☮️","✝️","☪️","🕉️","☸️","✡️","☯️","☦️","⛎","🆔","☢️","☣️","🚫","✅","❌","⭕","🛑","⛔","📛","💯","💢","♨️","❗","❕","❓","❔","‼️","⁉️","🔅","🔆","🔱","⚜️","🔰","♻️","💱","💲","➕","➖","✖️","➗","♾️","⚠️","🔮","💬","💤"] },
  { group: "Activities", emojis: ["⚽","🏀","🏈","⚾","🥎","🎾","🏐","🏉","🎱","🏓","🏸","🥊","🥅","⛳","🏹","🎣","🤿","🥌","🛷","🛹","⛸️","🎽","🎿","🏋️","🤼","🤸","🤺","🏇","⛷️","🏊","🏄","🚵","🚴","🏆","🥇","🥈","🥉","🏅","🎖️","🎗️","🎪","🎭","🎨","🎬","🎤","🎧","🎼","🎹","🥁","🎷","🎺","🎸","🪕","🎻","🎲","♟️","🎯","🎳","🎮","🎰","🧩"] },
];

export const FONTS = [
  { label: "Default font", value: "" },
  { label: "Serif", value: "Georgia, serif" },
  { label: "Sans serif", value: "Arial, sans-serif" },
  { label: "Verdana", value: "Verdana, sans-serif" },
  { label: "Monospace", value: "Courier New, monospace" },
];
export const SIZES = [
  { label: "Default size", value: "" }, { label: "Small", value: "14px" }, { label: "Medium", value: "20px" }, { label: "Large", value: "24px" }, { label: "Extra large", value: "30px" },
];
// Readable on the light and on the dark page.
export const TEXT_COLORS = [
  ["Grey", "#71717a"], ["Red", "#dc2626"], ["Orange", "#c2590c"], ["Gold", "#a16207"], ["Green", "#15803d"], ["Teal", "#0e7f86"], ["Blue", "#2563eb"], ["Indigo", "#6366f1"], ["Purple", "#9333ea"], ["Pink", "#db2777"],
] as const;
// Shown with dark text in both themes.
export const MARK_COLORS = [
  ["Yellow", "#fde68a"], ["Orange", "#fed7aa"], ["Red", "#fecaca"], ["Pink", "#fbcfe8"], ["Purple", "#e9d5ff"], ["Blue", "#bfdbfe"], ["Teal", "#a5f3ec"], ["Green", "#bbf7d0"], ["Grey", "#e4e4e7"],
] as const;
