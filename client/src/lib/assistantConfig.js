/** Configurazioni pronte da copiare con cui un assistente IA avvia il server di PDFix. */

/** Dove va ciascuna: un comando del terminale, `config.toml`, un file JSON. */
export const ASSISTANT_FORMATS = ['claude', 'codex', 'json']

/** Una parola di un comando del terminale. */
function shellWord(word, platform) {
  if (/^[\w@%+=:,./-]+$/.test(word)) return word
  if (platform !== 'win32') return `'${word.replace(/'/g, `'\\''`)}'`
  // I percorsi di Windows non contengono virgolette. Una barra rovesciata prima
  // di quella finale la annullerebbe, e PowerShell legge `$` e l'accento grave
  // fra virgolette doppie.
  const path = word.replace(/\\+$/, '$&$&')
  return /[$`]/.test(path) ? `'${path.replace(/'/g, "''")}'` : `"${path}"`
}

/**
 * @param {'claude'|'codex'|'json'} format
 * @param {{command: string, args: string[], env: Record<string, string>, platform: string}} launch
 */
export function assistantConfig(format, { command, args, env, platform }) {
  if (format === 'claude') {
    const variables = Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`])
    return ['claude', 'mcp', 'add', '--scope', 'user', 'pdfix', ...variables, '--', command, ...args]
      .map((word) => shellWord(word, platform))
      .join(' ')
  }
  if (format === 'codex') {
    // Una stringa TOML si scrive come una JSON.
    const pairs = Object.entries(env).map(([key, value]) => `${key} = ${JSON.stringify(value)}`)
    return [
      '[mcp_servers.pdfix]',
      `command = ${JSON.stringify(command)}`,
      `args = [${args.map((arg) => JSON.stringify(arg)).join(', ')}]`,
      `env = { ${pairs.join(', ')} }`,
    ].join('\n')
  }
  return JSON.stringify({ mcpServers: { pdfix: { command, args, env } } }, null, 2)
}
