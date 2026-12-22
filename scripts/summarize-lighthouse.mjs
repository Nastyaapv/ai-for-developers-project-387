import fs from 'node:fs';

const [, , reportPath, urlArg] = process.argv;

if (!reportPath) {
  console.error('Usage: summarize-lighthouse.mjs <lighthouse.json> [url]');
  process.exit(2);
}

const lhr = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const collectedAt = new Date().toISOString();
const categories = {};

for (const [id, category] of Object.entries(lhr.categories || {})) {
  categories[id] = category.score;
}

const categoryPriority = {
  accessibility: 1,
  seo: 2,
  'best-practices': 3,
  performance: 4,
};

const recommendations = {
  'meta-description': 'Добавить осмысленное описание страницы в meta description.',
  'landmark-one-main': 'Обернуть основное содержимое страницы в семантический элемент main.',
  'color-contrast': 'Поднять контраст текста и фона до минимального порога WCAG AA.',
  'image-alt': 'Добавить содержательный alt для информативных изображений или пустой alt для декоративных.',
  'html-has-lang': 'Указать корректный атрибут lang у элемента html.',
  'button-name': 'Добавить доступное имя кнопкам без видимого текста.',
  'label': 'Связать поля формы с подписями label.',
  'link-name': 'Добавить доступное имя ссылкам.',
  'heading-order': 'Выстроить последовательную иерархию заголовков.',
};

const findings = new Map();
const performanceScore = categories.performance ?? 1;
const includePerformanceOpportunities = performanceScore < 0.8;

for (const [categoryId, category] of Object.entries(lhr.categories || {})) {
  for (const ref of category.auditRefs || []) {
    if (!ref.weight) continue;

    const audit = lhr.audits?.[ref.id];
    if (!audit || audit.score === null || audit.score >= 1) continue;

    const mode = audit.scoreDisplayMode;
    if (!['binary', 'numeric'].includes(mode)) continue;

    if (categoryId === 'performance') {
      if (!includePerformanceOpportunities) continue;
      if (audit.details?.type !== 'opportunity') continue;
    } else if (mode !== 'binary') {
      continue;
    }

    if (findings.has(ref.id)) continue;

    const severity = audit.score === 0
      ? (categoryId === 'accessibility' ? 'high' : 'medium')
      : 'low';

    findings.set(ref.id, {
      key: `${categoryId}/${ref.id}`,
      audit_id: ref.id,
      category: categoryId,
      severity,
      score: audit.score,
      title: String(audit.title || ref.id),
      description: String(audit.description || ''),
      recommendation: recommendations[ref.id]
        || `Разобрать замечание Lighthouse «${audit.title || ref.id}» и исправить его в приложении.`,
    });
  }
}

const sorted = [...findings.values()].sort((a, b) => {
  const byCategory = (categoryPriority[a.category] || 9) - (categoryPriority[b.category] || 9);
  if (byCategory !== 0) return byCategory;
  const byScore = (a.score ?? 1) - (b.score ?? 1);
  if (byScore !== 0) return byScore;
  return a.audit_id.localeCompare(b.audit_id);
});

const MAX_FINDINGS = 5;
const limited = sorted.slice(0, MAX_FINDINGS);

const report = {
  status: 'ok',
  source: 'lighthouse',
  training: false,
  url: urlArg || lhr.finalDisplayedUrl || lhr.requestedUrl || null,
  collected_at: collectedAt,
  lighthouse_version: lhr.lighthouseVersion || null,
  requested_url: lhr.requestedUrl || null,
  final_url: lhr.finalDisplayedUrl || null,
  categories,
  findings: limited,
  total_findings: sorted.length,
  truncated: sorted.length > limited.length,
};

console.log(JSON.stringify(report, null, 2));
