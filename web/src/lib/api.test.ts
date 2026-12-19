import { describe, expect, it } from 'vitest'
import { Api } from './api'

describe('rawURL', () => {
  it('encodes the path and carries the token for subresource requests', () => {
    const api = new Api('tok en')
    expect(api.rawURL('dir/a b.svg')).toBe('/api/raw?path=dir%2Fa+b.svg&token=tok+en')
  })
})
