const BASE64_PREFIX = 'base64-'

// The signed-in user's id, read from the Supabase session cookie on this device.
// useSupabaseUser() is null until the session is verified over the network, so offline it cannot
// tell a signed-in user from a guest. This only says whose data is on the device; it is not
// verified, so never use it to decide whether the cloud may be read or written.
// @supabase/ssr stores the session as `base64-` + base64url JSON, split into `.0`, `.1`, ... when large.
export const readStoredUserId = (cookiePrefix: string): string | null => {
    if (typeof document === 'undefined') return null

    const cookies = new Map(document.cookie.split('; ').map((cookie): [string, string] => {
        const separator = cookie.indexOf('=')
        return [cookie.slice(0, separator), cookie.slice(separator + 1)]
    }))

    let raw = cookies.get(cookiePrefix) || ''
    if (!raw) {
        for (let i = 0; cookies.get(`${cookiePrefix}.${i}`); i++) raw += cookies.get(`${cookiePrefix}.${i}`)
    }
    if (!raw) return null

    try {
        let json = decodeURIComponent(raw)
        if (json.startsWith(BASE64_PREFIX)) {
            const base64 = json.slice(BASE64_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')
            json = new TextDecoder().decode(Uint8Array.from(atob(base64), char => char.charCodeAt(0)))
        }
        return JSON.parse(json)?.user?.id ?? null
    } catch {
        // Do not log the error: its message can quote part of the session
        console.error('Failed to read the stored session')
        return null
    }
}
