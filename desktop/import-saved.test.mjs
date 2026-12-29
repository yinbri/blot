import assert from 'node:assert/strict'
import test from 'node:test'
import { readSaved } from '../src/lib/import-saved.ts'

// These files are written by hand from what open-source readers and Meta's own schema say the exports hold.
// None is a real export.

test('Instagram, older shape: a link and a date under whatever the label is called', () => {
  const file = JSON.stringify({
    saved_saved_media: [
      { title: 'studio.one', string_map_data: { 'Saved on': { href: 'https://www.instagram.com/p/Cabc123_-/', timestamp: 1700000000 } } },
      {
        title: 'caf\u00c3\u00a9',
        string_map_data: { 'Opgeslagen op': { href: 'https://www.instagram.com/reel/Cxyz/', timestamp: 1700000100 } },
      },
      { title: 'listy', string_list_data: [{ href: 'https://www.instagram.com/p/Clist/', timestamp: 1700000200 }] },
      { title: 'no link here', string_map_data: { 'Saved on': { timestamp: 1 } } },
      { title: 'elsewhere', string_map_data: { 'Saved on': { href: 'https://evil.example/p/x/' } } },
    ],
  })
  const got = readSaved(file)
  assert.equal(got.from, 'Instagram')
  assert.deepEqual(
    got.posts.map((p) => [p.url, p.by, p.saved]),
    [
      ['https://www.instagram.com/p/Cabc123_-/', 'studio.one', 1700000000000],
      ['https://www.instagram.com/reel/Cxyz/', 'café', 1700000100000],
      ['https://www.instagram.com/p/Clist/', 'listy', 1700000200000],
    ],
  )
})

test('Instagram, newer shape: a list of labelled values, with the caption as the title', () => {
  const file = JSON.stringify([
    {
      timestamp: 1750000000,
      label_values: [
        { label: 'URL', value: 'https://www.instagram.com/reel/DnewShape/' },
        { label: 'Caption', value: 'Big type,\nlots of air\u200b' },
        { label: 'Owner', dict: [{ label: 'Username', value: 'type.daily' }] },
      ],
    },
    { timestamp: 1, label_values: [{ label: 'URL', value: 'javascript:alert(1)' }] },
  ])
  assert.deepEqual(readSaved(file).posts, [
    { url: 'https://www.instagram.com/reel/DnewShape/', title: 'Big type, lots of air', by: 'type.daily', saved: 1750000000000 },
  ])
})

test('Instagram as web pages: only post links are taken, once each', () => {
  const page =
    '<html><body><a href="https://www.instagram.com/p/One/">x</a><a href="https://www.instagram.com/p/One">again</a><a href="https://www.instagram.com/someone/">profile</a></body></html>'
  assert.deepEqual(
    readSaved(page).posts.map((p) => p.url),
    ['https://www.instagram.com/p/One'],
  )
})

test('TikTok favourites are found wherever the export keeps them', () => {
  const list = {
    FavoriteVideoList: [
      { Date: '2024-06-01 12:31:34', Link: 'https://www.tiktokv.com/share/video/7301234567890123456/' },
      { date: 'x', link: 'https://vm.tiktok.com/ZMabc/' },
      { Link: 'https://evil.example/v' },
    ],
  }
  for (const file of [
    { 'Likes and Favorites': { 'Favorite Videos': list } },
    { Activity: { 'Favorite Videos': list } },
    { 'Favorite Videos': list },
  ]) {
    const got = readSaved(JSON.stringify(file))
    assert.equal(got.from, 'TikTok')
    assert.deepEqual(
      got.posts.map((p) => p.url),
      ['https://www.tiktokv.com/share/video/7301234567890123456/', 'https://vm.tiktok.com/ZMabc/'],
    )
    assert.equal(new Date(got.posts[0].saved).getFullYear(), 2024)
    assert.equal(got.posts[1].saved, undefined)
  }
  assert.deepEqual(readSaved(JSON.stringify({ Activity: { 'Favorite Videos': { FavoriteVideoList: [] } } })).posts, [])
})

test('TikTok as text: date and link lines', () => {
  const got = readSaved(
    'Date: 2024-06-01 12:31:34\nLink: https://www.tiktokv.com/share/video/1/\n\nDate: 2024-06-02 08:00:00\nLink: https://www.tiktokv.com/share/video/2/\n',
    'Favorite Videos.txt',
  )
  assert.equal(got.posts.length, 2)
})

test('anything else is turned away with a plain reason', () => {
  assert.throws(() => readSaved('{ "saved_saved_media": ['), /damaged/)
  assert.throws(() => readSaved('{"profile":{}}'), /No saved posts/)
  assert.throws(() => readSaved('hello there'), /doesn’t look like/)
})
