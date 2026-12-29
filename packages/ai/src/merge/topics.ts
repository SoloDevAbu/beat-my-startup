import type { MergeSetId } from '@bms/shared';

export interface MergeTopic {
  set: Exclude<MergeSetId, 'general'>;
  /** Whole words and their plurals. A "*" at the end allows any ending. */
  keywords: readonly string[];
}

const topic = (set: MergeTopic['set'], words: string): MergeTopic => ({
  set,
  keywords: words.split(', '),
});

/**
 * How we recognize the kind of a startup, from the category it was listed under or from its website.
 * When two fit equally well, the first one wins, so the special ones come before the broad ones.
 */
export const MERGE_TOPICS: readonly MergeTopic[] = [
  topic(
    'ai-video',
    'ai video, video generat*, text to video, text-to-video, ai film, ai avatar, ai movie',
  ),
  topic(
    'ai-image',
    'ai image, ai photo, ai art, image generat*, text to image, text-to-image, ai headshot, ai portrait, ai picture',
  ),
  topic(
    'ai-agents',
    'ai agent, agentic, autonomous agent, multi-agent, agent framework, ai employee, ai worker, ai coworker',
  ),
  topic(
    'ai-automation',
    'ai automation, workflow automation, automation, automate*, no-code automation, zapier, integromat, n8n',
  ),
  topic(
    'vibe-coding',
    'vibe cod*, vibecod*, vibe-cod*, prompt to app, app from a prompt, ai app builder, ai coding',
  ),
  topic(
    'video-editing',
    'video edit*, edit video, subtitle, caption, trim video, footage, timeline editor, jump cut, screen record*',
  ),
  topic('podcast', 'podcast*, episode, audio show, show notes'),
  topic(
    'music',
    'music, song, audio, playlist, beat maker, melody, melodies, singer, band, album, lyric, voiceover, soundtrack, musician, sound effect',
  ),
  topic('resume-builders', 'resume, cv, cover letter, curriculum vitae'),
  topic(
    'hiring',
    'hiring, hire, recruit*, applicant, candidate, job board, job post*, talent, interview*, headhunt*',
  ),
  topic('figma-plugins', 'figma plugin, plugin for figma'),
  topic('figma-templates', 'figma template, figma file, template for figma, figma'),
  topic('framer-templates', 'framer template, template for framer, framer'),
  topic('webflow-templates', 'webflow template, webflow cloneable, webflow'),
  topic('notion-templates', 'notion template, template for notion, notion'),
  topic(
    'web-templates',
    'web template, website template, html template, landing page template, wordpress theme, tailwind template, next.js template, boilerplate, starter kit',
  ),
  topic('icon-sets', 'icon set, icon pack, icon, icon library, emoji pack'),
  topic(
    'ui-kits',
    'ui kit, component library, ui component, ui library, design system, react component',
  ),
  topic('wireframing', 'wireframe, wireframing, prototyp*, mockup, user flow, sitemap builder'),
  topic(
    'design-resources',
    'design resource, design asset, font, texture, illustration, brush pack, stock vector, color palette, freebie',
  ),
  topic(
    'website-builders',
    'website builder, site builder, build a website, build your website, landing page builder, no-code website, page builder',
  ),
  topic(
    'chrome-extensions',
    'chrome extension, browser extension, firefox add-on, chrome web store, extension',
  ),
  topic('link-in-bio', 'link in bio, link-in-bio, bio link, one link for, linktree'),
  topic(
    'social-media-management',
    'social media, social post, schedule post, instagram post, tweet, hashtag, content calendar, linkedin post, influencer',
  ),
  topic(
    'social-network',
    'social network, community, communities, friend, dating, meet people, chat with people, forum',
  ),
  topic(
    'email-marketing',
    'email marketing, email campaign, email automation, cold email, drip campaign, email outreach, mailing list, open rate',
  ),
  topic('newsletter', 'newsletter, substack, subscriber'),
  topic('email', 'email, inbox, email client, mailbox, email api, smtp, deliverability'),
  topic(
    'seo',
    'seo, backlink, keyword research, search engine, search ranking, google ranking, rank higher, serp, sitemap',
  ),
  topic(
    'advertising',
    'advertis*, ad creative, ad campaign, google ads, facebook ads, meta ads, ppc, ad network, sponsor*',
  ),
  topic(
    'branding',
    'branding, brand identity, logo, logo maker, brand kit, brand guideline, brand name',
  ),
  topic(
    'marketing',
    'marketing, lead generation, lead gen, growth hack*, sales funnel, landing page, go-to-market, affiliate, referral, testimonial',
  ),
  topic(
    'analytics',
    'analytics, metric, insight, web traffic, heatmap, dashboard, kpi, reporting, business intelligence, data visuali*',
  ),
  topic(
    'crypto',
    'crypto, cryptocurrenc*, bitcoin, ethereum, solana, token, trading bot, defi, stablecoin, memecoin',
  ),
  topic('web3', 'web3, nft, dao, dapp, metaverse, wallet connect, onchain, on-chain'),
  topic('blockchain', 'blockchain, smart contract, distributed ledger, validator, block explorer'),
  topic(
    'finance',
    'finance, financial, invoice, invoicing, accounting, bookkeeping, budget*, expense, banking, payment, invest, investing, investor, investment, tax, taxes, payroll, stock market, stocks, personal finance, money',
  ),
  topic(
    'e-commerce',
    'shop*, e-commerce, ecommerce, online store, storefront, marketplace, retail*, checkout, cart, merchant, dropship*, seller, inventory, order fulfil*',
  ),
  topic(
    'directory',
    'directory, directories, listing, curated list, list of tools, find the best, startup directory',
  ),
  topic(
    'bookmarking',
    'bookmark*, read later, read-it-later, save link, reading list, link manager, save articles',
  ),
  topic('news', 'news, headline, journalis*, breaking news, news feed, news reader, magazine'),
  topic('blogging', 'blog*, writer, article, content writing, cms, publishing platform, copywrit*'),
  topic(
    'research',
    'research*, scien*, paper, citation, academic, survey, literature review, experiment, lab',
  ),
  topic(
    'education',
    'education*, learn, learning, course, student, teacher, school, universit*, tutor*, lesson, quiz*, flashcard, exam, study, classroom, homework',
  ),
  topic(
    'gaming',
    'gaming, game, gamer, multiplayer, indie game, esport, steam, rpg, puzzle game, chess',
  ),
  topic(
    'entertainment',
    'entertainment, fun, comic, anime, event, ticket, concert, party, movies to watch, meme, trivia, celebrit*',
  ),
  topic(
    'internet-of-things',
    'iot, internet of things, smart home, smart device, sensor, wearable, home automation, connected device, raspberry pi, arduino',
  ),
  topic(
    'mobile-apps',
    'mobile app, ios app, android app, iphone app, app store screenshot, react native, flutter, push notification',
  ),
  topic(
    'programming-languages',
    'programming language, compiler, interpreter, type system, language server, transpiler',
  ),
  topic(
    'developer-tools',
    'developer tool, devtool, developer, api, sdk, cli, open source, open-source, debug*, monitoring, deploy*, ci/cd, database, web hosting, webhook, self-host*, observability, server',
  ),
  topic(
    'coding',
    'coding, code, code review, code editor, programming, programmer, github, git, pull request, ide, snippet, software engineer',
  ),
  topic(
    'video',
    'video, film, movie, animation, youtube, tiktok, reel, streaming, vlog*, storyboard',
  ),
  topic(
    'image',
    'image, photo, picture, photograph*, wallpaper, background remov*, screenshot, gallery, gif',
  ),
  topic(
    'design',
    'design, designer, graphic design, drawing, sketch, art, artist, interior design, creative',
  ),
  topic(
    'project-management',
    'project management, project, gantt, sprint, agile, scrum, roadmap, issue track*, milestone, kanban, team collaboration',
  ),
  topic(
    'productivity',
    'task, to-do, todo, productiv*, checklist, deadline, calendar, schedul*, reminder, note-taking, notes, planner, time tracking, workspace, habit, pomodoro, focus',
  ),
  topic(
    'ai',
    'ai, artificial intelligence, machine learning, llm, gpt, chatbot, copilot, neural, prompt, assistant',
  ),
  topic(
    'saas',
    'saas, subscription, b2b, churn, mrr, software as a service, crm, free trial, customer support, helpdesk, billing',
  ),
];
