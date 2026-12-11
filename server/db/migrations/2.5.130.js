exports.up = async knex => {
  await knex.schema.alterTable('pageHistory', table => table.index(['pageId', 'id']))
  await knex.schema.alterTable('pageTranslationJobs', table => {
    table.string('rollbackOf', 36)
  })
  await knex.schema.alterTable('pageTranslationItems', table => {
    table.integer('previousVersionId').unsigned()
    table.string('rollbackProof', 64)
    table.index(['targetPageId', 'kind'])
  })
}

exports.down = async knex => {
  await knex.schema.alterTable('pageHistory', table => table.dropIndex(['pageId', 'id']))
  await knex.schema.alterTable('pageTranslationItems', table => {
    table.dropIndex(['targetPageId', 'kind'])
    table.dropColumns('previousVersionId', 'rollbackProof')
  })
  await knex.schema.alterTable('pageTranslationJobs', table => table.dropColumn('rollbackOf'))
}
