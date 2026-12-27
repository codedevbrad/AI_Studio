const generated =
  /^(node_modules|binaries|builds|saved|intermediate|deriveddatacache|reports|__pycache__|dist|out)$/i
const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i
const privateName =
  /(?:^|[_. -])(?:(?:client[-_]?)?secrets?|credentials?|passwords?|(?:access|refresh|session)?tokens?|(?:private|api|access|signing|encryption|secret)[-_]?keys?|keystore|auth|crypto|encryption|env)(?:[_. -]|$)|Default(?:Crypto|Encryption)\.ini$|(?:gh[pousr]_|github_pat_|sk-)[\w-]{12,}|AKIA[A-Z0-9]{16}/i

// Use the same narrow rules for discovery and subsequent reads. This also
// rejects Windows streams, device paths, 8.3 aliases and navigation segments.
export function gamePathComponent(name: string) {
  return (
    name.length > 0 &&
    name.length <= 255 &&
    name.trim() === name &&
    !name.startsWith('.') &&
    !name.endsWith('.') &&
    !/[<>:"/\\|?*~\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(name) &&
    !reserved.test(name) &&
    !generated.test(name) &&
    !privateName.test(name)
  )
}
