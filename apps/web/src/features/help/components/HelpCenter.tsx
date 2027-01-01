import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useHelp } from '../help-context';
import { getTourById } from '../content/tours';
import type { HelpArticleDef, HelpCategory, TourId } from '../types';
import '../help.css';

/**
 * Help Center — searchable, role-aware help panel.
 *
 * Sections: guided tours (with start/restart + progress), searchable
 * articles, FAQs and category browsing. Everything is filtered by the
 * signed-in role, active permissions, plan entitlements and industry, so a
 * cashier never sees owner-only guidance and a locked-plan feature is
 * explained as locked rather than toured.
 */

type Section = 'home' | 'articles' | 'faqs' | 'tours';

const CATEGORIES: readonly HelpCategory[] = [
  'getting-started',
  'catalog',
  'inventory',
  'purchasing',
  'pos',
  'team',
  'finance',
  'ai',
  'subscription',
  'platform',
  'troubleshooting',
];

export function HelpCenter() {
  const { t } = useTranslation();
  const {
    visibleArticles,
    visibleFaqs,
    visibleTours,
    storage,
    industry,
    startTour,
    closeHelpCenter,
    markArticleViewed,
    helpCenterArticleId,
  } = useHelp();

  const [section, setSection] = useState<Section>('home');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HelpCategory | 'all'>('all');
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  // Deep-link: open a specific article when the panel was launched from a
  // contextual-help "Learn more" action.
  useEffect(() => {
    if (helpCenterArticleId) {
      setOpenArticleId(helpCenterArticleId);
      setSection('articles');
    }
  }, [helpCenterArticleId]);

  useEffect(() => {
    if (openArticleId) markArticleViewed(openArticleId);
  }, [openArticleId, markArticleViewed]);

  // Lock background scroll and allow Escape to close the Help Center drawer.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeHelpCenter();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [closeHelpCenter]);

  const q = query.trim().toLowerCase();

  const filteredArticles = useMemo(() => {
    return visibleArticles.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (!q) return true;
      const haystack = [
        t(a.titleKey as TranslationKey),
        t(a.summaryKey as TranslationKey),
        t(a.bodyKey as TranslationKey),
        ...a.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [visibleArticles, category, q, t]);

  const filteredFaqs = useMemo(() => {
    if (!q) return visibleFaqs;
    return visibleFaqs.filter((f) =>
      `${t(f.questionKey as TranslationKey)} ${t(f.answerKey as TranslationKey)}`
        .toLowerCase()
        .includes(q),
    );
  }, [visibleFaqs, q, t]);

  const filteredTours = useMemo(() => {
    if (!q) return visibleTours;
    return visibleTours.filter((tour) =>
      `${t(tour.titleKey as TranslationKey)} ${t(tour.descriptionKey as TranslationKey)}`
        .toLowerCase()
        .includes(q),
    );
  }, [visibleTours, q, t]);

  const openArticle = filteredArticles.find((a) => a.id === openArticleId) ?? null;

  const tourProgressLabel = (tourId: TourId) => {
    const index = storage.tourProgress[tourId];
    const tour = getTourById(tourId);
    if (index === undefined || !tour) return null;
    return t('help.center.tourProgress', {
      current: Math.min(index + 1, tour.steps.length),
      total: tour.steps.length,
    });
  };

  const renderArticleCard = (article: HelpArticleDef) => (
    <button
      key={article.id}
      type="button"
      className="help-article-card"
      onClick={() => {
        setOpenArticleId(article.id);
        setSection('articles');
      }}
    >
      <span className="help-article-card__category">
        {t(`help.category.${article.category}` as TranslationKey)}
      </span>
      <strong>{t(article.titleKey as TranslationKey)}</strong>
      <span className="help-article-card__summary">{t(article.summaryKey as TranslationKey)}</span>
      {storage.viewedArticles.includes(article.id) ? (
        <span className="help-article-card__read">{t('help.center.read')}</span>
      ) : null}
    </button>
  );

  return (
    <div
      className="help-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('help.center.title')}
    >
      <header className="help-center__head">
        <div className="help-center__heading">
          <h2>{t('help.center.title')}</h2>
          <p className="help-center__sub">{t('help.center.subtitle')}</p>
        </div>
        <button
          type="button"
          className="help-center__close"
          aria-label={t('help.center.close')}
          onClick={closeHelpCenter}
        >
          <X width={20} height={20} strokeWidth={1.85} aria-hidden="true" />
        </button>
      </header>

      <div className="help-center__search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('help.center.searchPlaceholder')}
          aria-label={t('help.center.searchLabel')}
        />
      </div>

      <nav className="help-center__tabs" aria-label={t('help.center.sections')}>
        {(
          [
            ['home', 'help.center.tabHome'],
            ['tours', 'help.center.tabTours'],
            ['articles', 'help.center.tabArticles'],
            ['faqs', 'help.center.tabFaqs'],
          ] as const
        ).map(([id, key]) => (
          <button
            key={id}
            type="button"
            className={`help-center__tab${section === id ? ' help-center__tab--active' : ''}`}
            aria-current={section === id ? 'page' : undefined}
            onClick={() => {
              setSection(id);
              setOpenArticleId(null);
            }}
          >
            {t(key as TranslationKey)}
          </button>
        ))}
      </nav>

      <div className="help-center__body">
        {section === 'home' ? (
          <div className="help-center__home">
            <h3>{t('help.center.featuredTours')}</h3>
            <ul className="help-tour-list">
              {visibleTours.slice(0, 4).map((tour) => (
                <li key={tour.id} className="help-tour-item">
                  <div>
                    <strong>{t(tour.titleKey as TranslationKey)}</strong>
                    <span>{t(tour.descriptionKey as TranslationKey)}</span>
                    <em>
                      {t('help.center.minutes', { count: tour.estimatedMinutes })}
                      {storage.completedTours.includes(tour.id)
                        ? ` · ${t('help.center.completed')}`
                        : tourProgressLabel(tour.id)
                          ? ` · ${tourProgressLabel(tour.id)}`
                          : ''}
                    </em>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => startTour(tour.id)}
                  >
                    {storage.completedTours.includes(tour.id)
                      ? t('help.center.restartTour')
                      : t('help.center.startTour')}
                  </button>
                </li>
              ))}
            </ul>
            <h3>{t('help.center.featuredArticles')}</h3>
            <div className="help-article-grid">
              {visibleArticles
                .filter((a) => a.featured)
                .slice(0, 4)
                .map(renderArticleCard)}
            </div>
          </div>
        ) : null}

        {section === 'tours' ? (
          <ul className="help-tour-list">
            {filteredTours.map((tour) => {
              const done = storage.completedTours.includes(tour.id);
              const progress = tourProgressLabel(tour.id);
              return (
                <li key={tour.id} className="help-tour-item">
                  <div>
                    <strong>{t(tour.titleKey as TranslationKey)}</strong>
                    <span>{t(tour.descriptionKey as TranslationKey)}</span>
                    <em>
                      {t('help.center.minutes', { count: tour.estimatedMinutes })}
                      {done ? ` · ${t('help.center.completed')}` : ''}
                      {!done && progress ? ` · ${progress}` : ''}
                    </em>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => startTour(tour.id)}
                  >
                    {done || progress ? t('help.center.restartTour') : t('help.center.startTour')}
                  </button>
                </li>
              );
            })}
            {filteredTours.length === 0 ? (
              <li className="help-center__empty">{t('help.center.noResults')}</li>
            ) : null}
          </ul>
        ) : null}

        {section === 'articles' ? (
          openArticle ? (
            <article className="help-article">
              <button
                type="button"
                className="help-article__back"
                onClick={() => setOpenArticleId(null)}
              >
                ← {t('help.center.backToArticles')}
              </button>
              <span className="help-article-card__category">
                {t(`help.category.${openArticle.category}` as TranslationKey)}
              </span>
              <h3>{t(openArticle.titleKey as TranslationKey)}</h3>
              <p className="help-article__summary">{t(openArticle.summaryKey as TranslationKey)}</p>
              {t(openArticle.bodyKey as TranslationKey)
                .split(/\n{2,}/)
                .map((para: string, i: number) => (
                  <p key={i}>{para}</p>
                ))}
              {openArticle.industryTipKeys?.[industry ?? 'grocery'] ? (
                <p className="help-article__industry">
                  {t(openArticle.industryTipKeys[industry ?? 'grocery'] as TranslationKey)}
                </p>
              ) : null}
              <div className="help-article__actions">
                {openArticle.route ? (
                  <Link
                    to={openArticle.route}
                    className="btn btn--secondary btn--sm"
                    onClick={closeHelpCenter}
                  >
                    {t(openArticle.routeLabelKey as TranslationKey)}
                  </Link>
                ) : null}
                {openArticle.tourId &&
                visibleTours.some((tour) => tour.id === openArticle.tourId) ? (
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => {
                      closeHelpCenter();
                      startTour(openArticle.tourId as TourId);
                    }}
                  >
                    {t('help.center.startTour')}
                  </button>
                ) : null}
              </div>
            </article>
          ) : (
            <>
              <div
                className="help-center__cats"
                role="group"
                aria-label={t('help.center.categories')}
              >
                <button
                  type="button"
                  className={`help-center__cat${category === 'all' ? ' help-center__cat--active' : ''}`}
                  onClick={() => setCategory('all')}
                >
                  {t('help.center.allCategories')}
                </button>
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`help-center__cat${category === c ? ' help-center__cat--active' : ''}`}
                    onClick={() => setCategory(c)}
                  >
                    {t(`help.category.${c}` as TranslationKey)}
                  </button>
                ))}
              </div>
              <div className="help-article-grid">{filteredArticles.map(renderArticleCard)}</div>
              {filteredArticles.length === 0 ? (
                <p className="help-center__empty">{t('help.center.noResults')}</p>
              ) : null}
            </>
          )
        ) : null}

        {section === 'faqs' ? (
          <ul className="help-faq-list">
            {filteredFaqs.map((faq) => (
              <li key={faq.id} className="help-faq-item">
                <button
                  type="button"
                  className="help-faq-item__q"
                  aria-expanded={openFaqId === faq.id}
                  onClick={() => setOpenFaqId(openFaqId === faq.id ? null : faq.id)}
                >
                  {t(faq.questionKey as TranslationKey)}
                </button>
                {openFaqId === faq.id ? (
                  <p className="help-faq-item__a">{t(faq.answerKey as TranslationKey)}</p>
                ) : null}
              </li>
            ))}
            {filteredFaqs.length === 0 ? (
              <li className="help-center__empty">{t('help.center.noResults')}</li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
