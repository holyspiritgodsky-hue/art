(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const quickInitialShare = $('#quick-initial-share');
  const quickDilution = $('#quick-dilution');
  const dilution = $('#dilution');
  const growth = $('#growth');
  const multiple = $('#multiple');
  const investment = $('#investment');
  const preMoney = $('#pre-money');
  const ownRevenue = $('#own-revenue');
  const ownGrowth = $('#own-growth');
  const ownMultiple = $('#own-multiple');
  const ownValuation = $('#own-valuation');
  const ownValuationButton = $('#own-valuation-button');
  const shareValuation = $('#share-valuation');
  const shareText = $('#share-text');
  const shareStatus = $('#share-status');
  const decisionShareText = $('#decision-share-text');
  const decisionSharePreview = $('#decision-share-preview');
  const decisionShareStatus = $('#decision-share-status');
  const form = $('#investment-form');
  const terms = $('#investment-terms');
  const investButton = $('#invest-button');
  const storyDecisionFeedback = $('#story-decision-feedback');
  const result = $('#experiment-result');
  const projectionSteps = [...document.querySelectorAll('.projection-steps li')];
  const projectionStatus = $('#projection-status');
  const resultFinal = $('#result-final');
  let projectionTimer = null;
  let followProjection = false;
  let choice = '';
  const profitMargin = 0.2;
  const questionsAsked = new Set();
  const answers = {
    business: '“我们给小工厂提供设备监测服务，客户希望减少停机。上一年收入 1,000 万元，但客户是否持续续约，还需要核验。”',
    risk: '“目前最大的客户贡献了约四成收入。如果客户流失，增长计划可能受到很大影响；我们的经营现金流也还需要核实。”',
    funding: '“计划用 200 万元扩充销售和交付团队。不过新增客户的获客成本、回款周期和增长速度还没有得到独立验证。”'
  };
  const format = (number) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(number);
  const formatShare = (number) => {
    if (number > 0 && number < 0.01) return '<0.01';
    if (number > 99.99 && number < 100) return '>99.99';
    return format(number);
  };
  const moneyParts = (amountWan) => amountWan >= 10000
    ? { value: format(amountWan / 10000), unit: '亿元' }
    : { value: format(amountWan), unit: '万元' };
  const money = (amountWan) => {
    const parts = moneyParts(amountWan);
    return `${parts.value} ${parts.unit}`;
  };

  function scrollToReveal(element) {
    if (!followProjection) return;
    const rect = element.getBoundingClientRect();
    const distance = Math.min(rect.bottom - window.innerHeight + 32, rect.top - 24);
    if (distance > 0) {
      window.scrollBy({
        top: distance,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      });
    }
  }

  function finishProjection() {
    window.clearTimeout(projectionTimer);
    projectionTimer = null;
    projectionSteps.forEach((step) => { step.hidden = false; });
    resultFinal.hidden = false;
    projectionStatus.textContent = '';
  }

  function startProjection() {
    window.clearTimeout(projectionTimer);
    followProjection = true;
    resultFinal.hidden = true;
    projectionSteps.forEach((step) => { step.hidden = true; });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finishProjection();
      return;
    }
    function reveal(index) {
      if (index === projectionSteps.length) {
        finishProjection();
        scrollToReveal(resultFinal.querySelector('.result-grid'));
        return;
      }
      projectionSteps[index].hidden = false;
      projectionStatus.textContent = `正在呈现推演过程 ${index + 1} / ${projectionSteps.length}`;
      scrollToReveal(projectionSteps[index]);
      projectionTimer = window.setTimeout(() => reveal(index + 1), 900);
    }
    reveal(0);
  }

  function updateQuick() {
    const initialShare = Number(quickInitialShare.value);
    const rate = Number(quickDilution.value);
    $('#quick-initial-value').textContent = `${initialShare}%`;
    $('#quick-dilution-value').textContent = `${rate}%`;
    $('#quick-share').textContent = `${format(initialShare * (1 - rate / 100))}%`;
    $('#quick-formula').textContent = `按比例稀释：${initialShare}% ×（1 − ${rate}%）`;
  }

  function updateLabels() {
    $('#growth-value').textContent = `${growth.value}%`;
    $('#multiple-value').textContent = `${format(Number(multiple.value))} 倍`;
    $('#dilution-value').textContent = `${dilution.value}%`;
  }

  function updateInvestmentButton() {
    investButton.textContent = investment.validity.valid
      ? `是，投资 ${money(Number(investment.value))}`
      : '是，投资';
  }

  function renderResult() {
    if (choice === 'invest' && (!investment.validity.valid || !preMoney.validity.valid)) {
      window.clearTimeout(projectionTimer);
      projectionTimer = null;
      result.hidden = true;
      $('#form-error').textContent = '请填写有效的投资金额和投前估值。';
      return false;
    }
    $('#form-error').textContent = '';
    const annualGrowth = Number(growth.value) / 100;
    const valuationMultiple = Number(multiple.value);
    const dilutionRate = Number(dilution.value) / 100;
    const annualRevenue = 1000;
    const fiveYearRevenue = annualRevenue * (1 + annualGrowth) ** 5;
    const futureRevenue = annualRevenue * (1 + annualGrowth) ** 10;
    const futureProfit = futureRevenue * profitMargin;
    const futureValue = futureProfit * valuationMultiple;
    const declined = choice === 'decline';
    const amount = Number(investment.value);
    const valuation = Number(preMoney.value);
    const initialShare = declined ? 0 : amount / (valuation + amount);
    const finalShare = initialShare * (1 - dilutionRate);
    const stakeValue = futureValue * finalShare;
    const choiceText = {
      invest: '你选择了投资。',
      decline: '你选择了暂时不投。'
    };
    $('#decision-summary').textContent = choiceText[choice];
    const revenueParts = moneyParts(futureRevenue);
    const valueParts = moneyParts(futureValue);
    const stakeParts = moneyParts(stakeValue);
    $('#future-revenue').textContent = revenueParts.value;
    $('#future-revenue-unit').textContent = `${revenueParts.unit} / 年`;
    $('#future-value').textContent = valueParts.value;
    $('#future-value-unit').textContent = valueParts.unit;
    $('#equity-label').textContent = '稀释后持股比例';
    $('#future-equity').textContent = declined ? '无持股' : `${formatShare(finalShare * 100)}%`;
    $('#equity-unit').textContent = declined ? '未投资' : `初始持股 ${formatShare(initialShare * 100)}%`;
    $('#stake-value').textContent = declined ? '无持股' : stakeParts.value;
    $('#stake-unit').textContent = declined ? '未投资' : `${stakeParts.unit} / 非现金收益`;
    $('#projection-start').textContent = declined
      ? `你暂时不投。企业上一年收入为 ${money(annualRevenue)}。`
      : `投入 ${money(amount)}，投前估值 ${money(valuation)}，初始持股 ${formatShare(initialShare * 100)}%。`;
    $('#projection-five').textContent = `按十年复合年均增长 ${growth.value}% 等速折算，第 5 年收入约 ${money(fiveYearRevenue)}；实际逐年增长可能不同。`;
    $('#projection-ten').textContent = `按十年复合年均增长 ${growth.value}% 假设，第 10 年收入约 ${money(futureRevenue)}；按假设净利润率 20%，净利润约 ${money(futureProfit)}，以 ${format(valuationMultiple)} 倍利润估值，企业股权价值约 ${money(futureValue)}。`;
    $('#projection-stake').textContent = declined
      ? '你没有参与投资，因此不持有股权。企业未来收入和价值仅为假设，不代表你获得收益。'
      : `假设累计稀释 ${dilution.value}% 后，持股 ${formatShare(finalShare * 100)}%，对应的假设股权价值约 ${money(stakeValue)}；这不是现金收益。`;
    const detail = $('#calculation-detail');
    detail.replaceChildren();
    const lines = [
      `十年后年收入：${money(annualRevenue)} × (1 + ${growth.value}%)¹⁰ ≈ ${money(futureRevenue)}。`,
      `十年后净利润：${money(futureRevenue)} × 20% ≈ ${money(futureProfit)}。`,
      `十年后企业股权价值：${money(futureProfit)} × ${format(valuationMultiple)} ≈ ${money(futureValue)}。`
    ];
    if (!declined) {
      lines.push(`初始持股：${money(amount)} ÷ (${money(valuation)} + ${money(amount)}) ≈ ${formatShare(initialShare * 100)}%。`);
      lines.push(`稀释后持股：${formatShare(initialShare * 100)}% × (1 − ${dilution.value}%) ≈ ${formatShare(finalShare * 100)}%。`);
      lines.push(`股权对应价值：${money(futureValue)} × ${formatShare(finalShare * 100)}% ≈ ${money(stakeValue)}。计算使用未四舍五入的数值。`);
    }
    lines.forEach((line) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      detail.append(paragraph);
    });
    result.hidden = false;
    return true;
  }

  function renderOwnValuation() {
    $('#own-growth-value').textContent = `${ownGrowth.value}%`;
    $('#own-multiple-value').textContent = `${format(Number(ownMultiple.value))} 倍`;
    const valid = ownRevenue.validity.valid;
    $('#revenue-error').textContent = ownRevenue.value && !valid ? '请填写有效的企业收入。' : '';
    shareValuation.disabled = !valid;
    shareStatus.textContent = '';
    $('#share-preview').hidden = true;
    if (!valid) {
      $('#own-future-value').textContent = '—';
      shareText.value = '';
      return;
    }
    const futureValue = Number(ownRevenue.value) * (1 + Number(ownGrowth.value) / 100) ** 10 * profitMargin * Number(ownMultiple.value);
    $('#own-future-value').textContent = money(futureValue);
    shareText.value = `按创投机构的乐观假设，我的企业十年后价值可能达到 ${money(futureValue)}。你也来试试：gameart.top/lab`;
  }

  quickInitialShare.addEventListener('input', updateQuick);
  quickDilution.addEventListener('input', updateQuick);
  [growth, multiple, dilution].forEach((input) => {
    input.addEventListener('input', () => {
      updateLabels();
      if (!result.hidden) renderResult();
    });
  });
  document.querySelectorAll('[data-question]').forEach((button) => {
    button.addEventListener('click', () => {
      const question = button.dataset.question;
      questionsAsked.add(question);
      document.querySelectorAll('[data-question]').forEach((item) => {
        item.setAttribute('aria-pressed', String(item === button));
      });
      $('#meeting-answer').textContent = answers[question];
      $('#question-count').textContent = `已了解 ${questionsAsked.size} / 3 个问题`;
    });
  });
  [investment, preMoney].forEach((input) => {
    input.addEventListener('input', () => {
      updateInvestmentButton();
      if (!result.hidden) renderResult();
      else if (investment.validity.valid && preMoney.validity.valid) $('#form-error').textContent = '';
    });
  });
  ownValuationButton.addEventListener('click', () => {
    ownValuation.hidden = !ownValuation.hidden;
    ownValuationButton.setAttribute('aria-expanded', String(!ownValuation.hidden));
    if (!ownValuation.hidden) ownRevenue.focus();
  });
  [ownRevenue, ownGrowth, ownMultiple].forEach((input) => input.addEventListener('input', renderOwnValuation));
  async function copyShareText(text, preview, status) {
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      preview.hidden = false;
      text.focus();
      text.select();
      status.textContent = '请手动复制分享内容。';
      return;
    }
    try {
      await navigator.clipboard.writeText(text.value);
      preview.hidden = true;
      status.textContent = '已复制分享内容。';
    } catch (error) {
      console.error('复制分享内容失败', error);
      preview.hidden = false;
      text.focus();
      text.select();
      status.textContent = '复制失败，请手动复制分享内容。';
    }
  }
  shareValuation.addEventListener('click', () => {
    copyShareText(shareText, $('#share-preview'), shareStatus);
  });
  $('#share-decision').addEventListener('click', () => {
    decisionShareText.value = `这家公司计划融资 200 万元，我选择${choice === 'invest' ? '投' : '暂时不投'}。换成你，会投吗？https://gameart.top/lab/`;
    copyShareText(decisionShareText, decisionSharePreview, decisionShareStatus);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const decision = event.submitter && event.submitter.value;
    if (decision !== 'invest' && decision !== 'decline') {
      $('#form-error').textContent = '请选择是否投资。';
      return;
    }
    choice = decision;
    decisionSharePreview.hidden = true;
    decisionShareStatus.textContent = '';
    if (renderResult()) {
      $('#result-title').focus();
      startProjection();
    } else {
      terms.open = true;
      (investment.validity.valid ? preMoney : investment).reportValidity();
    }
  });
  $('#story-invest-button').addEventListener('click', () => {
    storyDecisionFeedback.textContent = '你选择投资，但晶华光学不接受你的投资。';
  });
  $('#story-decline-button').addEventListener('click', () => {
    storyDecisionFeedback.textContent = '你选择暂时不投，和当时的我们做了相同决定。';
  });
  window.addEventListener('wheel', () => { followProjection = false; }, { passive: true });
  window.addEventListener('touchstart', () => { followProjection = false; }, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)
        && !event.target.closest('input, select, textarea, button')) {
      followProjection = false;
    }
  });
  updateQuick();
  updateLabels();
  updateInvestmentButton();
})();
