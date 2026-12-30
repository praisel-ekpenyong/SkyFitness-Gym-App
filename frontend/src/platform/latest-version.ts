const MARK = 'latest'

export function openLatestVersion() {
  location.replace(`?${MARK}=${Date.now()}${location.hash}`)
}

export function dropLatestMark() {
  if (new URLSearchParams(location.search).has(MARK)) history.replaceState(history.state, '', location.pathname + location.hash)
}
