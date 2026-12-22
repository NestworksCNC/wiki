// 仅将本次授权结果交给同源 Wiki 的登录弹窗。
;(function () {
  const query = new URLSearchParams(window.location.search)
  window.history.replaceState(null, '', window.location.pathname)
  if (window.opener) {
    window.opener.postMessage({
      type: 'wiki.support.oauth',
      error: query.has('error') || query.has('error_description'),
      access_token: query.get('access_token'),
      refresh_token: query.get('refresh_token'),
      user_id: query.get('user_id'),
      state: query.get('state')
    }, window.location.origin)
  }
  window.setTimeout(() => window.close(), 150)
})()
