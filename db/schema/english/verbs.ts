/**
 * english.verbs — tablas para verbos regulares e irregulares
 *
 * Este archivo fue restaurado como re-export compatible con el path
 * @/db/schema/english/verbs que usan las API routes de verbos.
 * El schema 'english' se reutiliza desde @/lib/db/schemas/english.schema
 * para no duplicar la declaración de pgSchema.
 */
import {
  pgSchema,
  uuid,
  text,
  integer,
  timestamp,
  index,
} from 'drizzle-orm/pg-core'

// Reutiliza el mismo schema 'english' que usa el resto del proyecto
// (mismo nombre → misma instancia de pgSchema en Postgres)
const englishSchema = pgSchema('english')

// ─── Enums ──────────────────────────────────────────────────────────────────
export const verbTypeEnum = englishSchema.enum('verb_type', [
  'regular',
  'irregular',
])

export const verbFormEnum = englishSchema.enum('verb_form', [
  'base',
  'past',
  'participle',
])

// ─── Tabla: english.verbs ────────────────────────────────────────────────────
export const verbs = englishSchema.table(
  'verbs',
  {
    id:         uuid('id').defaultRandom().primaryKey(),
    base:       text('base').notNull(),
    past:       text('past').notNull(),
    participle: text('participle').notNull(),
    spanish:    text('spanish').notNull(),
    type:       verbTypeEnum('type').notNull(),
    group:      text('group'),
    difficulty: integer('difficulty').default(1).notNull(),
    createdAt:  timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    baseIdx: index('english_verbs_base_idx').on(t.base),
    typeIdx: index('english_verbs_type_idx').on(t.type),
  }),
)

// ─── Tabla: english.verb_sentences ──────────────────────────────────────────
export const verbSentences = englishSchema.table(
  'verb_sentences',
  {
    id:         uuid('id').defaultRandom().primaryKey(),
    verbId:     uuid('verb_id')
                  .references(() => verbs.id, { onDelete: 'cascade' })
                  .notNull(),
    form:       verbFormEnum('form').notNull(),
    sentence:   text('sentence').notNull(),
    sentenceEs: text('sentence_es'),
    createdAt:  timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    verbIdx: index('english_verb_sentences_verb_idx').on(t.verbId),
    formIdx: index('english_verb_sentences_form_idx').on(t.form),
  }),
)

// ─── Tabla: english.verb_phrases ────────────────────────────────────────────
export const verbPhrases = englishSchema.table(
  'verb_phrases',
  {
    id:          uuid('id').defaultRandom().primaryKey(),
    verbId:      uuid('verb_id')
                   .references(() => verbs.id, { onDelete: 'cascade' })
                   .notNull(),
    phrase:      text('phrase').notNull(),
    translation: text('translation'),
    createdAt:   timestamp('created_at').defaultNow().notNull(),
  },
  (t) => ({
    verbIdx: index('english_verb_phrases_verb_idx').on(t.verbId),
  }),
)

// ─── Types inferidos ─────────────────────────────────────────────────────────
export type Verb         = typeof verbs.$inferSelect
export type NewVerb      = typeof verbs.$inferInsert
export type VerbSentence = typeof verbSentences.$inferSelect
export type VerbPhrase   = typeof verbPhrases.$inferSelect
