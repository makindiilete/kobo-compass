import type { State } from '../engine/types'

/**
 * Reads and writes the state in a private GitHub Gist.
 * Plain fetch against the GitHub REST API; no server of our own.
 */

export const GIST_FILE = 'kobo-compass.json'
const API = 'https://api.github.com/gists'

export interface Remote {
  state: State
  updatedAt: string
}

export class GistError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function readGist(token: string, gistId: string): Promise<Remote> {
  const res = await check(await fetch(`${API}/${gistId}`, { headers: headers(token), cache: 'no-store' }))
  const gist = (await res.json()) as GistResponse
  return { state: await contentOf(gist, token), updatedAt: gist.updated_at }
}

/** When the Gist last changed, without downloading it twice. */
export async function gistUpdatedAt(token: string, gistId: string): Promise<string> {
  const res = await check(await fetch(`${API}/${gistId}`, { headers: headers(token), cache: 'no-store' }))
  return ((await res.json()) as GistResponse).updated_at
}

export async function writeGist(token: string, gistId: string, state: State): Promise<string> {
  const res = await check(
    await fetch(`${API}/${gistId}`, {
      method: 'PATCH',
      headers: { ...headers(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(state, null, 1) } } }),
    }),
  )
  return ((await res.json()) as GistResponse).updated_at
}

/** Creates a new PRIVATE Gist holding the state. Returns its id. */
export async function createGist(token: string, state: State): Promise<{ id: string; updatedAt: string }> {
  const res = await check(
    await fetch(API, {
      method: 'POST',
      headers: { ...headers(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: 'Kobo Compass data (private)',
        public: false,
        files: { [GIST_FILE]: { content: JSON.stringify(state, null, 1) } },
      }),
    }),
  )
  const gist = (await res.json()) as GistResponse
  return { id: gist.id, updatedAt: gist.updated_at }
}

function headers(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  }
}

async function check(res: Response): Promise<Response> {
  if (res.ok) return res
  const reason =
    res.status === 401
      ? 'The token was refused. Check it has the gist scope and has not expired.'
      : res.status === 404
        ? 'Gist not found. Check the Gist id, and that the token belongs to its owner.'
        : `GitHub answered ${res.status}.`
  throw new GistError(res.status, reason)
}

interface GistResponse {
  id: string
  updated_at: string
  files: Record<string, { content?: string; truncated?: boolean; raw_url?: string } | undefined>
}

async function contentOf(gist: GistResponse, token: string): Promise<State> {
  const file = gist.files[GIST_FILE]
  if (!file) throw new GistError(422, `The Gist has no ${GIST_FILE} file.`)
  let text = file.content ?? ''
  if (file.truncated && file.raw_url) text = await (await check(await fetch(file.raw_url, { headers: headers(token) }))).text()
  const state = JSON.parse(text) as State
  if (state.version !== 1) throw new GistError(422, 'The Gist file is not a Kobo Compass state.')
  return state
}
