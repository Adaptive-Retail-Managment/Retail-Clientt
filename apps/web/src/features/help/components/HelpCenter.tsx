import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ChevronRight,
  Compass,
  HelpCircle,
  LifeBuoy,
  Play,
  RotateCcw,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useHelp } from '../help-context';
import { getTourById } from '../content/tours';
import { getTutorialById } from '../content/tutorials';
import { getTroubleshootById } from '../content/troubleshooting';
import type {
  HelpCategory,
  HelpFaqDef,
  HelpTutorialDef,
  HelpTroubleshootDef,
  TourDef,
  TourId,
  WalkthroughGroup,
} from '../types';
import '../help.css';

/**
 * Help Center — the product learning and support center.
 *
 * Four primary sections, each independently accessible from the landing
 * page: Walkthroughs (interactive tours on real UI), Tutorials (detailed
 * guides), FAQs (expandable Q&A) and Troubleshooting (problem → cause →
 * resolution). One search box queries all four sections at once and shows
 * the section type, description and category for every result.
 *
 * All lists are pre-filtered by role, permissions and plan entitlements, so
 * users only ever see content they can actually use.
 */

type Section = 'home' | 'walkthroughs' | 'tutorials' | 'faqs' | 'troubleshooting';
type Detail =
  | { kind: 'tutorial'; id: string }
  | { kind: 'faq'; id: string }
  | { kind: 'troubleshoot'; id: string }
  | null;

const WALKTHROUGH_GROUPS: readonly WalkthroughGroup[] = [
  'getting-started',
  'products',
  'stock',
  'money',
  'people',
  'pos',
  'reports',
  'subscription',
];

const FAQ_CATEGORIES: readonly HelpCategory[] = [
  'getting-started',
  'catalog',
  'inventory',
  'finance',
  'team',
  'pos',
  'reports',
  'subscription',
  'settings',
];

const TROUBLESHOOT_CATEGORIES: readonly HelpCategory[] = [
  'getting-started',
  'catalog',
  'inventory',
  'finance',
  'team',
  'pos',
  'reports',
  'ai',
  'subscription',
];

interface SearchResult {
  kind: 'walkthrough' | 'tutorial' | 'faq' | 'troubleshoot';
  id: string;
  title: string;
  description: string;
  category: HelpCategory | WalkthroughGroup;
}

export function HelpCenter() {
  const { t } = useTranslation();
  const {
    visibleTours,
    visibleTutorials,
    visibleFaqs,
    visibleTroubleshoots,
    storage,
    industry,
    startTour,
    closeHelpCenter,
    markContentViewed,
    helpCenterContentId,
  } = useHelp();

  const [section, setSection] = useState<Section>('home');
  const [detail, setDetail] = useState<Detail>(null);
  const [query, setQuery] = useState('');
  const [tourGroup, setTourGroup] = useState<WalkthroughGroup | 'all'>('all');
  const [tutorialCategory, setTutorialCategory] = useState<HelpCategory | 'all'>('all');
  const [faqCategory, setFaqCategory] = useState<HelpCategory | 'all'>('all');
  const [tsCategory, setTsCategory] = useState<HelpCategory | 'all'>('all');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  // Deep-link: a contextual-help "Learn more" opens the matching content.
  useEffect(() => {
    if (!helpCenterContentId) return;
    if (getTutorialById(helpCenterContentId)) {
      setDetail({ kind: 'tutorial', id: helpCenterContentId });
      setSection('tutorials');
    } else if (visibleFaqs.some((f) => f.id === helpCenterContentId)) {
      setDetail({ kind: 'faq', id: helpCenterContentId });
      setSection('faqs');
      setOpenFaqId(helpCenterContentId);
    } else if (getTroubleshootById(helpCenterContentId)) {
      setDetail({ kind: 'troubleshoot', id: helpCenterContentId });
      setSection('troubleshooting');
    }
  }, [helpCenterContentId, visibleFaqs]);

  useEffect(() => {
    if (detail) markContentViewed(detail.id);
  }, [detail, markContentViewed]);

  // Lock background scroll and allow Escape to close the Help Center panel.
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
  const searching = q.length > 0;

  const tourProgressLabel = (tourId: TourId) => {
    const index = storage.tourProgress[tourId];
    const tour = getTourById(tourId);
    if (index === undefined || !tour) return null;
    return t('help.center.tourProgress', {
      current: Math.min(index + 1, tour.steps.length),
      total: tour.steps.length,
    });
  };

  const goSection = (next: Section) => {
    setSection(next);
    setDetail(null);
    setOpenFaqId(null);
  };

  // ── Unified search across all four sections ────────────────────────
  const searchResults = useMemo<SearchResult[]>(() => {
    if (!searching) return [];
    const results: SearchResult[] = [];
    for (const tour of visibleTours) {
      const title = t(tour.titleKey as TranslationKey);
      const description = t(tour.descriptionKey as TranslationKey);
      if (`${title} ${description}`.toLowerCase().includes(q)) {
        results.push({
          kind: 'walkthrough',
          id: tour.id,
          title,
          description,
          category: tour.group,
        });
      }
    }
    for (const tutorial of visibleTutorials) {
      const title = t(tutorial.titleKey as TranslationKey);
      const description = t(tutorial.summaryKey as TranslationKey);
      if (
        `${title} ${description} ${t(tutorial.introKey as TranslationKey)}`
          .toLowerCase()
          .includes(q)
      ) {
        results.push({
          kind: 'tutorial',
          id: tutorial.id,
          title,
          description,
          category: tutorial.module,
        });
      }
    }
    for (const faq of visibleFaqs) {
      const title = t(faq.questionKey as TranslationKey);
      const description = t(faq.answerKey as TranslationKey);
      if (`${title} ${description}`.toLowerCase().includes(q)) {
        results.push({
          kind: 'faq',
          id: faq.id,
          title,
          description,
          category: faq.category,
        });
      }
    }
    for (const entry of visibleTroubleshoots) {
      const title = t(entry.titleKey as TranslationKey);
      const description = t(entry.problemKey as TranslationKey);
      if (`${title} ${description}`.toLowerCase().includes(q)) {
        results.push({
          kind: 'troubleshoot',
          id: entry.id,
          title,
          description,
          category: entry.category,
        });
      }
    }
    return results;
  }, [searching, q, visibleTours, visibleTutorials, visibleFaqs, visibleTroubleshoots, t]);

  const openSearchResult = (result: SearchResult) => {
    if (result.kind === 'walkthrough') {
      closeHelpCenter();
      startTour(result.id as TourId);
      return;
    }
    if (result.kind === 'tutorial') {
      setDetail({ kind: 'tutorial', id: result.id });
      setSection('tutorials');
    } else if (result.kind === 'faq') {
      setDetail({ kind: 'faq', id: result.id });
      setSection('faqs');
      setOpenFaqId(result.id);
    } else {
      setDetail({ kind: 'troubleshoot', id: result.id });
      setSection('troubleshooting');
    }
  };

  // ── Section data ───────────────────────────────────────────────────
  const filteredTours = visibleTours.filter(
    (tour) => tourGroup === 'all' || tour.group === tourGroup,
  );
  const filteredFaqs = visibleFaqs.filter(
    (faq) => faqCategory === 'all' || faq.category === faqCategory,
  );
  const filteredTs = visibleTroubleshoots.filter(
    (entry) => tsCategory === 'all' || entry.category === tsCategory,
  );

  const activeTutorial =
    detail?.kind === 'tutorial' ? getTutorialById(detail.id) : undefined;
  const activeTroubleshoot =
    detail?.kind === 'troubleshoot' ? getTroubleshootById(detail.id) : undefined;
  const activeFaq =
    detail?.kind === 'faq' ? visibleFaqs.find((f) => f.id === detail.id) : undefined;

  const tutorialById = (id: string) => getTutorialById(id);
  const troubleshootById = (id: string) => getTroubleshootById(id);
  const faqById = (id: string) => visibleFaqs.find((f) => f.id === id);
  const tourById = (id: TourId) => getTourById(id);

  const relatedButtons = (links: {
    tutorialId?: string;
    tourId?: TourId;
    faqId?: string;
    troubleshootId?: string;
  }) => {
    const items: { key: string; label: string; onClick: () => void }[] = [];
    if (links.tutorialId) {
      const tutorial = tutorialById(links.tutorialId);
      if (tutorial) {
        items.push({
          key: `tut-${tutorial.id}`,
          label: t('help.center.relatedTutorial', {
            title: t(tutorial.titleKey as TranslationKey),
          }),
          onClick: () => setDetail({ kind: 'tutorial', id: tutorial.id }),
        });
      }
    }
    if (links.tourId) {
      const tour = tourById(links.tourId);
      if (tour && visibleTours.some((vt) => vt.id === tour.id)) {
        items.push({
          key: `tour-${tour.id}`,
          label: t('help.center.relatedWalkthrough', {
            title: t(tour.titleKey as TranslationKey),
          }),
          onClick: () => {
            closeHelpCenter();
            startTour(tour.id);
          },
        });
      }
    }
    if (links.faqId) {
      const faq = faqById(links.faqId);
      if (faq) {
        items.push({
          key: `faq-${faq.id}`,
          label: t('help.center.relatedFaq', {
            title: t(faq.questionKey as TranslationKey),
          }),
          onClick: () => {
            setDetail({ kind: 'faq', id: faq.id });
            setSection('faqs');
            setOpenFaqId(faq.id);
          },
        });
      }
    }
    if (links.troubleshootId) {
      const entry = troubleshootById(links.troubleshootId);
      if (entry) {
        items.push({
          key: `ts-${entry.id}`,
          label: t('help.center.relatedTroubleshoot', {
            title: t(entry.titleKey as TranslationKey),
          }),
          onClick: () => setDetail({ kind: 'troubleshoot', id: entry.id }),
        });
      }
    }
    if (items.length === 0) return null;
    return (
      <div className="help-related">
        <h4>{t('help.center.relatedHelp')}</h4>
        <ul>
          {items.map((item) => (
            <li key={item.key}>
              <button type="button" className="help-related__link" onClick={item.onClick}>
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const tourCard = (tour: TourDef) => {
    const done = storage.completedTours.includes(tour.id);
    const progress = tourProgressLabel(tour.id);
    return (
      <li key={tour.id} className="help-tour-item">
        <div className="help-tour-item__main">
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
          {done || progress ? (
            <RotateCcw width={14} height={14} aria-hidden="true" />
          ) : (
            <Play width={14} height={14} aria-hidden="true" />
          )}
          {done || progress ? t('help.center.restartTour') : t('help.center.startTour')}
        </button>
      </li>
    );
  };

  const renderTutorialDetail = (tutorial: HelpTutorialDef) => (
    <article className="help-detail">
      <button
        type="button"
        className="help-detail__back"
        onClick={() => {
          setDetail(null);
          setSection('tutorials');
        }}
      >
        ← {t('help.center.backToTutorials')}
      </button>
      <span className="help-detail__badge">{t('help.section.tutorials')}</span>
      <h3>{t(tutorial.titleKey as TranslationKey)}</h3>
      <p className="help-detail__intro">{t(tutorial.introKey as TranslationKey)}</p>

      {tutorial.images && tutorial.images.length > 0 ? (
        <div className="help-detail__images">
          {tutorial.images.map((src) => (
            <img
              key={src}
              src={src}
              alt={t(tutorial.titleKey as TranslationKey)}
              loading="lazy"
            />
          ))}
        </div>
      ) : null}

      <section className="help-detail__block">
        <h4>{t('help.tutorial.whatItDoes')}</h4>
        <p>{t(tutorial.whatKey as TranslationKey)}</p>
      </section>
      <section className="help-detail__block">
        <h4>{t('help.tutorial.whenToUse')}</h4>
        <p>{t(tutorial.whenKey as TranslationKey)}</p>
      </section>
      <section className="help-detail__block">
        <h4>{t('help.tutorial.prerequisites')}</h4>
        <ul>
          {tutorial.prerequisiteKeys.map((key) => (
            <li key={key}>{t(key as TranslationKey)}</li>
          ))}
        </ul>
      </section>
      <section className="help-detail__block">
        <h4>{t('help.tutorial.steps')}</h4>
        <ol className="help-detail__steps">
          {tutorial.steps.map((step) => (
            <li key={step.titleKey}>
              <strong>{t(step.titleKey as TranslationKey)}</strong>
              <p>{t(step.bodyKey as TranslationKey)}</p>
            </li>
          ))}
        </ol>
      </section>
      {tutorial.industryTipKeys?.[industry ?? 'grocery'] ? (
        <p className="help-detail__industry">
          {t(tutorial.industryTipKeys[industry ?? 'grocery'] as TranslationKey)}
        </p>
      ) : null}
      {tutorial.exampleKey ? (
        <section className="help-detail__block help-detail__block--example">
          <h4>{t('help.tutorial.example')}</h4>
          <p>{t(tutorial.exampleKey as TranslationKey)}</p>
        </section>
      ) : null}
      {tutorial.noteKeys && tutorial.noteKeys.length > 0 ? (
        <section className="help-detail__block">
          <h4>{t('help.tutorial.notes')}</h4>
          <ul>
            {tutorial.noteKeys.map((key) => (
              <li key={key}>{t(key as TranslationKey)}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {tutorial.mistakeKeys && tutorial.mistakeKeys.length > 0 ? (
        <section className="help-detail__block help-detail__block--mistakes">
          <h4>{t('help.tutorial.commonMistakes')}</h4>
          <ul>
            {tutorial.mistakeKeys.map((key) => (
              <li key={key}>{t(key as TranslationKey)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="help-detail__actions">
        {tutorial.route ? (
          <Link
            to={tutorial.route}
            className="btn btn--secondary btn--sm"
            onClick={closeHelpCenter}
          >
            {tutorial.routeLabelKey
              ? t(tutorial.routeLabelKey as TranslationKey)
              : t('help.center.openPage')}
          </Link>
        ) : null}
        {tutorial.tourId && visibleTours.some((tour) => tour.id === tutorial.tourId) ? (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => {
              closeHelpCenter();
              startTour(tutorial.tourId as TourId);
            }}
          >
            <Play width={14} height={14} aria-hidden="true" />
            {t('help.center.startWalkthrough')}
          </button>
        ) : null}
      </div>

      {tutorial.relatedTutorialIds && tutorial.relatedTutorialIds.length > 0 ? (
        <div className="help-related">
          <h4>{t('help.center.relatedTutorials')}</h4>
          <ul>
            {tutorial.relatedTutorialIds.map((id) => {
              const related = tutorialById(id);
              if (!related) return null;
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="help-related__link"
                    onClick={() => setDetail({ kind: 'tutorial', id })}
                  >
                    {t(related.titleKey as TranslationKey)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {relatedButtons({ tourId: tutorial.tourId })}
    </article>
  );

  const renderTroubleshootDetail = (entry: HelpTroubleshootDef) => (
    <article className="help-detail">
      <button
        type="button"
        className="help-detail__back"
        onClick={() => {
          setDetail(null);
          setSection('troubleshooting');
        }}
      >
        ← {t('help.center.backToTroubleshooting')}
      </button>
      <span className="help-detail__badge help-detail__badge--warning">
        {t('help.section.troubleshooting')}
      </span>
      <h3>{t(entry.titleKey as TranslationKey)}</h3>

      <section className="help-detail__block">
        <h4>{t('help.troubleshoot.problem')}</h4>
        <p>{t(entry.problemKey as TranslationKey)}</p>
      </section>
      <section className="help-detail__block">
        <h4>{t('help.troubleshoot.possibleCauses')}</h4>
        <ul>
          {entry.causeKeys.map((key) => (
            <li key={key}>{t(key as TranslationKey)}</li>
          ))}
        </ul>
      </section>
      <section className="help-detail__block">
        <h4>{t('help.troubleshoot.resolution')}</h4>
        <ol className="help-detail__steps">
          {entry.resolutionKeys.map((key) => (
            <li key={key}>{t(key as TranslationKey)}</li>
          ))}
        </ol>
      </section>
      <section className="help-detail__block help-detail__block--escalate">
        <h4>{t('help.troubleshoot.stillStuck')}</h4>
        <p>{t(entry.escalateKey as TranslationKey)}</p>
      </section>
      {relatedButtons(entry.related ?? {})}
    </article>
  );

  const renderFaqDetail = (faq: HelpFaqDef) => (
    <article className="help-detail">
      <button
        type="button"
        className="help-detail__back"
        onClick={() => {
          setDetail(null);
          setSection('faqs');
        }}
      >
        ← {t('help.center.backToFaqs')}
      </button>
      <span className="help-detail__badge">{t('help.section.faqs')}</span>
      <h3>{t(faq.questionKey as TranslationKey)}</h3>
      <p className="help-detail__intro">{t(faq.answerKey as TranslationKey)}</p>
      {relatedButtons(faq.related ?? {})}
    </article>
  );

  const categoryChips = <T extends string>(
    options: readonly T[],
    active: T | 'all',
    onPick: (value: T | 'all') => void,
    labelFor: (value: T) => string,
  ) => (
    <div className="help-center__cats" role="group" aria-label={t('help.center.categories')}>
      <button
        type="button"
        className={`help-center__cat${active === 'all' ? ' help-center__cat--active' : ''}`}
        onClick={() => onPick('all')}
      >
        {t('help.center.allCategories')}
      </button>
      {options.map((c) => (
        <button
          key={c}
          type="button"
          className={`help-center__cat${active === c ? ' help-center__cat--active' : ''}`}
          onClick={() => onPick(c)}
        >
          {labelFor(c)}
        </button>
      ))}
    </div>
  );

  const sectionCards: {
    id: Exclude<Section, 'home'>;
    icon: typeof Compass;
    titleKey: string;
    descKey: string;
    count: number;
  }[] = [
    {
      id: 'walkthroughs',
      icon: Compass,
      titleKey: 'help.section.walkthroughs',
      descKey: 'help.section.walkthroughsDesc',
      count: visibleTours.length,
    },
    {
      id: 'tutorials',
      icon: BookOpen,
      titleKey: 'help.section.tutorials',
      descKey: 'help.section.tutorialsDesc',
      count: visibleTutorials.length,
    },
    {
      id: 'faqs',
      icon: HelpCircle,
      titleKey: 'help.section.faqs',
      descKey: 'help.section.faqsDesc',
      count: visibleFaqs.length,
    },
    {
      id: 'troubleshooting',
      icon: LifeBuoy,
      titleKey: 'help.section.troubleshooting',
      descKey: 'help.section.troubleshootingDesc',
      count: visibleTroubleshoots.length,
    },
  ];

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
        <Search width={16} height={16} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('help.center.searchPlaceholder')}
          aria-label={t('help.center.searchLabel')}
        />
      </div>

      {!searching ? (
        <nav className="help-center__tabs" aria-label={t('help.center.sections')}>
          <button
            type="button"
            className={`help-center__tab${section === 'home' ? ' help-center__tab--active' : ''}`}
            aria-current={section === 'home' ? 'page' : undefined}
            onClick={() => goSection('home')}
          >
            {t('help.center.tabHome')}
          </button>
          {sectionCards.map((card) => (
            <button
              key={card.id}
              type="button"
              className={`help-center__tab${section === card.id ? ' help-center__tab--active' : ''}`}
              aria-current={section === card.id ? 'page' : undefined}
              onClick={() => goSection(card.id)}
            >
              {t(card.titleKey as TranslationKey)}
            </button>
          ))}
        </nav>
      ) : null}

      <div className="help-center__body">
        {searching ? (
          <div className="help-search-results">
            <p className="help-search-results__count">
              {t('help.center.searchResults', { count: searchResults.length })}
            </p>
            <ul className="help-search-results__list">
              {searchResults.map((result) => (
                <li key={`${result.kind}-${result.id}`}>
                  <button
                    type="button"
                    className="help-search-result"
                    onClick={() => openSearchResult(result)}
                  >
                    <span className="help-search-result__meta">
                      <span className="help-search-result__type">
                        {t(`help.section.${result.kind === 'walkthrough' ? 'walkthroughs' : result.kind === 'troubleshoot' ? 'troubleshooting' : result.kind === 'tutorial' ? 'tutorials' : 'faqs'}` as TranslationKey)}
                      </span>
                      <span className="help-search-result__cat">
                        {t(
                          `help.category.${result.category === 'getting-started' ? 'getting-started' : result.category}` as TranslationKey,
                        )}
                      </span>
                    </span>
                    <strong>{result.title}</strong>
                    <span className="help-search-result__desc">{result.description}</span>
                  </button>
                </li>
              ))}
            </ul>
            {searchResults.length === 0 ? (
              <p className="help-center__empty">{t('help.center.noResults')}</p>
            ) : null}
          </div>
        ) : null}

        {!searching && section === 'home' ? (
          <div className="help-center__home">
            <div className="help-section-grid">
              {sectionCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    className="help-section-card"
                    onClick={() => goSection(card.id)}
                  >
                    <span className="help-section-card__icon">
                      <Icon width={22} height={22} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="help-section-card__text">
                      <strong>{t(card.titleKey as TranslationKey)}</strong>
                      <span>{t(card.descKey as TranslationKey)}</span>
                    </span>
                    <span className="help-section-card__count">
                      {t('help.center.itemCount', { count: card.count })}
                    </span>
                    <ChevronRight width={18} height={18} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {!searching && section === 'walkthroughs' ? (
          <div>
            {categoryChips(WALKTHROUGH_GROUPS, tourGroup, setTourGroup, (g) =>
              t(`help.group.${g}` as TranslationKey),
            )}
            {WALKTHROUGH_GROUPS.filter((g) => tourGroup === 'all' || g === tourGroup).map(
              (group) => {
                const tours = filteredTours.filter((tour) => tour.group === group);
                if (tours.length === 0) return null;
                return (
                  <section key={group} className="help-walkthrough-group">
                    <h3>{t(`help.group.${group}` as TranslationKey)}</h3>
                    <ul className="help-tour-list">{tours.map(tourCard)}</ul>
                  </section>
                );
              },
            )}
            {filteredTours.length === 0 ? (
              <p className="help-center__empty">{t('help.center.noResults')}</p>
            ) : null}
          </div>
        ) : null}

        {!searching && section === 'tutorials' ? (
          detail?.kind === 'tutorial' && activeTutorial ? (
            renderTutorialDetail(activeTutorial)
          ) : (
            <div>
              {categoryChips(
                [...new Set(visibleTutorials.map((tutorial) => tutorial.module))] as HelpCategory[],
                tutorialCategory,
                setTutorialCategory,
                (c) => t(`help.category.${c}` as TranslationKey),
              )}
              <ul className="help-card-list">
                {visibleTutorials
                  .filter(
                    (tutorial) =>
                      tutorialCategory === 'all' ||
                      tutorial.module === tutorialCategory,
                  )
                  .map((tutorial) => (
                    <li key={tutorial.id}>
                      <button
                        type="button"
                        className="help-content-card"
                        onClick={() => setDetail({ kind: 'tutorial', id: tutorial.id })}
                      >
                        <span className="help-content-card__meta">
                          <span className="help-content-card__type">
                            {t('help.section.tutorials')}
                          </span>
                          <span className="help-content-card__cat">
                            {t(`help.category.${tutorial.module}` as TranslationKey)}
                          </span>
                        </span>
                        <strong>{t(tutorial.titleKey as TranslationKey)}</strong>
                        <span className="help-content-card__desc">
                          {t(tutorial.summaryKey as TranslationKey)}
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
              {visibleTutorials.length === 0 ? (
                <p className="help-center__empty">{t('help.center.noResults')}</p>
              ) : null}
            </div>
          )
        ) : null}

        {!searching && section === 'faqs' ? (
          detail?.kind === 'faq' && activeFaq ? (
            renderFaqDetail(activeFaq)
          ) : (
            <div>
              {categoryChips(FAQ_CATEGORIES, faqCategory, setFaqCategory, (c) =>
                t(`help.category.${c}` as TranslationKey),
              )}
              <ul className="help-faq-list">
                {filteredFaqs.map((faq) => (
                  <li key={faq.id} className="help-faq-item">
                    <button
                      type="button"
                      className="help-faq-item__q"
                      aria-expanded={openFaqId === faq.id}
                      onClick={() => {
                        const next = openFaqId === faq.id ? null : faq.id;
                        setOpenFaqId(next);
                        if (next) setDetail({ kind: 'faq', id: next });
                      }}
                    >
                      {t(faq.questionKey as TranslationKey)}
                    </button>
                    <span className="help-faq-item__cat">
                      {t(`help.category.${faq.category}` as TranslationKey)}
                    </span>
                    {openFaqId === faq.id ? (
                      <div className="help-faq-item__body">
                        <p className="help-faq-item__a">{t(faq.answerKey as TranslationKey)}</p>
                        {relatedButtons(faq.related ?? {})}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              {filteredFaqs.length === 0 ? (
                <p className="help-center__empty">{t('help.center.noResults')}</p>
              ) : null}
            </div>
          )
        ) : null}

        {!searching && section === 'troubleshooting' ? (
          detail?.kind === 'troubleshoot' && activeTroubleshoot ? (
            renderTroubleshootDetail(activeTroubleshoot)
          ) : (
            <div>
              {categoryChips(TROUBLESHOOT_CATEGORIES, tsCategory, setTsCategory, (c) =>
                t(`help.category.${c}` as TranslationKey),
              )}
              <ul className="help-card-list">
                {filteredTs.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      className="help-content-card"
                      onClick={() => setDetail({ kind: 'troubleshoot', id: entry.id })}
                    >
                      <span className="help-content-card__meta">
                        <span className="help-content-card__type help-content-card__type--warning">
                          <Wrench width={12} height={12} aria-hidden="true" />
                          {t('help.section.troubleshooting')}
                        </span>
                        <span className="help-content-card__cat">
                          {t(`help.category.${entry.category}` as TranslationKey)}
                        </span>
                      </span>
                      <strong>{t(entry.titleKey as TranslationKey)}</strong>
                      <span className="help-content-card__desc">
                        {t(entry.problemKey as TranslationKey)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {filteredTs.length === 0 ? (
                <p className="help-center__empty">{t('help.center.noResults')}</p>
              ) : null}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
