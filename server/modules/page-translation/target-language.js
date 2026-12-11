function isTranslationTargetDisabled(code) {
  return /^(en|zh)(?:[-_]|$)/i.test(code)
}

module.exports = { isTranslationTargetDisabled }
