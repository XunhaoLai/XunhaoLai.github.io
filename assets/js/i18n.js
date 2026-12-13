/* Bilingual EN / 中文 translation layer for XunhaoLai.github.io.
 * Default language is English (authoritative HTML in index.html).
 * On first switch to Chinese, original English DOM snapshots are cached in a
 * WeakMap so switching back to English is an exact, lossless restore.
 */
(function () {
  'use strict';

  const LANG_KEY = 'xh-lang';
  const root = document.documentElement;
  const cache = new WeakMap();

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

  function snap(el) {
    let s = cache.get(el);
    if (!s) {
      s = { html: el.innerHTML, text: el.textContent, attrs: {} };
      cache.set(el, s);
    }
    return s;
  }

  function setHtml(el, zh, isZh) {
    if (!el || zh == null) return;
    const s = snap(el);
    el.innerHTML = isZh ? zh : s.html;
  }

  function setText(el, zh, isZh) {
    if (!el || zh == null) return;
    const s = snap(el);
    el.textContent = isZh ? zh : s.text;
  }

  function setAttr(el, attr, zh, isZh) {
    if (!el || zh == null) return;
    const s = snap(el);
    if (!(attr in s.attrs)) s.attrs[attr] = el.getAttribute(attr);
    const val = isZh ? zh : s.attrs[attr];
    if (val == null) el.removeAttribute(attr);
    else el.setAttribute(attr, val);
  }

  function mapHtml(scope, sel, list, isZh) {
    if (!scope) return;
    const els = $$(sel, scope);
    for (let i = 0; i < els.length && i < list.length; i++) {
      if (list[i] != null) setHtml(els[i], list[i], isZh);
    }
  }

  function mapText(scope, sel, list, isZh) {
    if (!scope) return;
    const els = $$(sel, scope);
    for (let i = 0; i < els.length && i < list.length; i++) {
      if (list[i] != null) setText(els[i], list[i], isZh);
    }
  }

  /* ── exact reusable badge / action / button translations ──────────── */

  const EXACT_BADGES = {
    'new': '最新',
    'First Author': '第一作者',
    'Co-Design': '软硬协同',
    'Tech Report': '技术报告',
    'Tech Report · Dec 2026': '技术报告 · 2026 年 12 月',
    'Technical Report · Dec 2026': '技术报告 · 2026 年 12 月',
    'arXiv · Dec 2026': 'arXiv · 2026 年 12 月',
    'sparse attention': '稀疏注意力',
    'hardware co-design': '软硬协同',
    'storage · serving': '存储 · 推理',
    'foundation model': '基础模型',
    'linear attention': '线性注意力',
    'architecture': '模型架构',
    'inference': '长文本推理',
    'agentic MoE': '智能体 MoE',
    'pre-training': '预训练',
    'model merging': '模型合并',
    'optimization': '优化器',
    'memory efficiency': '显存效率',
    'reasoning · RL': '推理 · 强化学习',
    'context parallelism': '上下文并行',
    'inference acceleration': '推理加速',
    'open source': '开源项目',
    'open source · MIT': '开源 · MIT',
    'new · MIT': '最新 · MIT',
    '1M context': '1M 上下文',
    'training-free': '免训练',
    'agent RL · sparse': '智能体 RL · 稀疏',
    'agent RL': '智能体 RL',
    'training systems': '训练系统',
    'diagnosis': '故障诊断',
    'simulation': '性能仿真'
  };

  const EXACT_BTNS = {
    'read deep dive + 5-pillar lab →': '阅读五组件深挖 + 交互实验室 →',
    'read deep dive + tree-cp lab →': '阅读深挖笔记 + Tree-CP 实验室 →',
    'read deep dive + graph lab →': '阅读深挖笔记 + 依赖图实验室 →',
    'read note + RDMA–NVMe sim →': '阅读笔记 + RDMA–NVMe 仿真 →',
    'read note + system flow →': '阅读笔记 + 系统流程 →',
    'read note + state viz →': '阅读笔记 + 状态可视化 →',
    'read note + interactive matrix →': '阅读笔记 + 稀疏矩阵交互 →',
    'read note →': '阅读笔记 →',
    'explore →': '查看项目 →',
    'explore + ring sim →': '查看项目 + 环通信仿真 →',
    '‹ prev': '‹ 上一篇',
    'next ›': '下一篇 ›',
    'copy': '复制',
    'code': '代码',
    'paper': '论文',
    'MSA2 paper': 'MSA2 论文',
    'MSA paper': 'MSA 论文',
    'MFlashKV paper': 'MFlashKV 论文',
    'Paper (PDF)': '论文 PDF',
    'Technical Report (PDF)': '技术报告 PDF',
    'Code (MSA)': '代码 (MSA)',
    'GitHub Repo': 'GitHub 仓库',
    'Design Doc': '设计文档',
    'Kernel Repo →': '算子仓库 →',
    'Project Repo →': '项目仓库 →',
    'Code Walkthrough →': '代码解析 →',
    'Read Paper Note →': '阅读论文笔记 →',
    'Tree-MSA →': 'Tree-MSA 论文 →',
    'MSA2 Paper →': 'MSA2 论文 →',
    'MSA Paper →': 'MSA 论文 →',
    'MFlashKV Paper →': 'MFlashKV 论文 →',
    'MSA2 Attention Paper →': 'MSA2 注意力论文 →',
    'MFlashKV Storage Paper →': 'MFlashKV 存储论文 →',
    'MFlashKV Co-Design →': 'MFlashKV 存储协同 →',
    'Deployed in M4 →': '部署于 M4 →',
    'Next gen: MSA2 →': '下一代：MSA2 →',
    'NSA Paper (arXiv)': 'NSA 原论文 (arXiv)',
    'Baseline': '基线对照'
  };

  /* ── per-view translation specs ────────────────────────────────────── */

  function applyShell(isZh) {
    setText($('.skip'), '跳至正文', isZh);
    setText($('#drawer-open'), '目录', isZh);
    setAttr($('#drawer-open'), 'aria-label', '打开文件浏览器', isZh);
    setHtml($('#tree-pane .pane-title'), '文件浏览器 <span class="sub">~/xunhaolai</span>', isZh);
    setHtml($('#tree-pane .pane-foot'), '<b>j/k</b> 切换 · <b>/</b> 命令 · <b>t</b> 主题 · <b>l</b> 语言 · <b>?</b>', isZh);
    setText($('.sb-host'), 'minimax · 北京', isZh);
    setText($('.view-foot .sp'), '本地托管字体 · 无追踪', isZh);
    setText($('#lb-close'), '关闭 · Esc', isZh);
    setAttr($('#cmd'), 'placeholder', '输入 help 查看命令', isZh);
    setAttr($('#cmd'), 'aria-label', '命令行输入', isZh);

    // Reusable badges, buttons, pager hints, read hints, copy buttons
    // (skip .sec-jump & #contact .cp[data-copy] whose parent HTML is swapped by view functions)
    $$('.badge').forEach((el) => {
      const orig = snap(el).text.trim();
      if (EXACT_BADGES[orig]) setText(el, EXACT_BADGES[orig], isZh);
    });
    $$('.read-hint, .btn-pill, .pub-foot a, .proj-foot a, .cp[data-copy-code], .pager i, [data-viz-param="base"]').forEach((el) => {
      const orig = snap(el).text.trim();
      if (EXACT_BTNS[orig]) setText(el, EXACT_BTNS[orig], isZh);
    });
    $$('#out .cp[data-copy]').forEach((btn) => {
      const t = btn.textContent.trim();
      if (t === 'copy' || t === '复制') btn.textContent = isZh ? '复制' : 'copy';
      else if (t === 'copied' || t === '已复制') btn.textContent = isZh ? '已复制' : 'copied';
    });
    $$('.lb-body .nav button').forEach((el) => {
      const orig = snap(el).text.trim();
      if (orig === '‹ prev') setText(el, '‹ 上一张', isZh);
      else if (orig === 'next ›') setText(el, '下一张 ›', isZh);
    });
    // TL;DR & overview labels
    $$('.post-tldr-label').forEach((el) => {
      const orig = snap(el).text.trim();
      if (orig === 'tldr') setText(el, '核心摘要', isZh);
      else if (orig === 'overview') setText(el, '项目概览', isZh);
    });
    // Pause / play buttons on viz cards
    $$('[data-viz-pause]').forEach((btn) => {
      const isPlay = btn.textContent.trim() === 'play' || btn.textContent.trim() === '播放';
      if (isZh) {
        btn.textContent = isPlay ? '播放' : '暂停';
        btn.setAttribute('aria-label', isPlay ? '播放动画' : '暂停动画');
      } else {
        btn.textContent = isPlay ? 'play' : 'pause';
        btn.setAttribute('aria-label', isPlay ? 'Play animation' : 'Pause animation');
      }
    });
  }

  function applyAbout(isZh) {
    const v = $('#about');
    if (!v) return;
    setAttr(v, 'data-title', '关于', isZh);
    setText($('.affil', v), '研究科学家 · MiniMax · 北京', isZh);
    mapText(v, '.hero-bio .ln--txt', [
      '我的研究方向聚焦于高效大模型扩展（Efficient Model Scaling）——',
      '围绕算法、基础设施与数据进行全栈软硬协同设计。',
      '我致力于探索在受限算力与显存条件下，',
      '兼顾训练效率、推理吞吐与数据效率的模型架构与训练范式。',
      ''
    ], isZh);
    // Hide the empty 5th line cleanly in zh
    const bioLines = $$('.hero-bio .ln--txt', v);
    if (bioLines[4]) bioLines[4].style.display = isZh ? 'none' : '';

    // Section-header-only labels (.k); rows replaced in full by lineReplace below must not be mutated beforehand
    const ks = $$(':scope > .ln--txt > .k', v);
    const kMap = {
      'selected': '代表工作',
      'latest': '最新工作',
      'education': '教育背景',
      'experience': '工作与实习'
    };
    ks.forEach((k) => {
      const orig = snap(k).text.trim();
      if (kMap[orig]) setText(k, kMap[orig], isZh);
    });

    // Featured 3 cards (manually curated: MSA2, MFlashKV, FlexPrefill)
    const cards = $$('.feat-card', v);
    cards.forEach((c) => {
      const m = $('.feat-meta > span:first-child', c);
      if (m && snap(m).text.trim() === 'Dec 2026') setText(m, '2026 年 12 月', isZh);
    });
    if (cards[0]) {
      setHtml($('.badge--stat', cards[0]), '<b>8.00×</b> FP8 解码', isZh);
      setText($('p', cards[0]), '以 Shared-KV MQA、无指数多头索引、4× Softmax Pool、双层前瞻与 MagiSparse 上下文并行全面驱动 MiniMax-M4 的每一层注意力。', isZh);
    }
    if (cards[1]) {
      setHtml($('.badge--stat', cards[1]), '<b>1.5–1.8×</b> 对比 Janus', isZh);
      setText($('p', cards[1]), '基于 GPU 驱动 RDMA–NVMe 卸载（CUDA SM90+ 与昇腾 950），让 3T 级 MiniMax-M4 直接从池化 SSD 以 HBM 级吞吐提供服务。', isZh);
    }
    if (cards[2]) {
      setHtml($('.badge--stat', cards[2]), '<b>免训练</b> 即插即用', isZh);
      setText($('p', cards[2]), '在线通过 JSD 切换 Vertical-Slash 与 Block-Sparse 稀疏模式，并按累积注意力权重动态分配算力预算 —— ICLR 2025 Top 1.77% Oral。', isZh);
    }

    // Education & Experience lines (direct .ln--txt children after .feat-grid)
    const lines = $$(':scope > .ln--txt', v);
    const lineReplace = [
      ['School of Intelligence Science and Technology', '<span class="k">北京大学</span>智能学院'],
      ['Master’s degree, Machine Learning · 2023 – 2026', '机器学习方向 硕士 · 2023 – 2026'],
      ['Yuanpei College', '<span class="k">北京大学</span>元培学院'],
      ['Bachelor’s degree, Data Science and Big Data Technology · 2019 – 2023', '数据科学与大数据技术 学士 · 2019 – 2023'],
      ['Research scientist · General Model Team · Jun 2025 – present', '<span class="k">MiniMax</span>研究科学家 · 通用大模型团队 · 2025 年 6 月至今'],
      ['Model architecture and pre-training — architecture design and', '模型架构与预训练 —— 负责 MiniMax <a href="#paper-m2" data-open="paper:m2">M2</a>、<a href="#paper-msa" data-open="paper:msa">M3</a> 与 <a href="#paper-m4" data-open="paper:m4">M4</a> 系列的'],
      ['pre-training of MiniMax’s', '模型架构设计与预训练，开展软硬算法协同（<a href="#paper-msa2" data-open="paper:msa2">MSA2</a>、<a href="#paper-mflashkv" data-open="paper:mflashkv">MFlashKV</a>），'],
      ['co-designing hardware and algorithms', '使万亿级长上下文模型在异构加速器集群上实现高效训练与低延迟推理。'],
      ['train and infer efficiently across heterogeneous accelerators.', ''],
      ['Intern · Seed Foundation Model · Mar 2024 – Jun 2025 · 1 yr 4 mos', '<span class="k">字节跳动</span>实习生 · Seed 基础模型团队 · 2024 年 3 月 – 2025 年 6 月'],
      ['Long-context acceleration — training and inference acceleration', '长上下文加速 —— 开展长序列训练与推理加速（<a href="#paper-flexprefill" data-open="paper:flexprefill">FlexPrefill</a>）、'],
      ['for long-context models', '预训练权重合并（<a href="#paper-pma" data-open="paper:pma">PMA</a>）以及基础模型架构探索（<a href="#paper-seed15" data-open="paper:seed15">Seed1.5</a>）。'],
      ['and architectural exploration for foundation models', ''],
      ['Intern · Enterprise Application Division · Oct 2023 – Feb 2024 · 5 mos', '<span class="k">智谱 AI</span>实习生 · 企业应用事业部 · 2023 年 10 月 – 2024 年 2 月'],
      ['Enterprise ChatBI — built an LLM-backed ChatBI system and', '企业级 ChatBI —— 构建基于大模型的 ChatBI 系统，并通过后训练研发自然语言转 SQL（NL2SQL）模型。'],
      ['developed the natural-language-to-SQL', ''],
      ['Google Scholar', '<span class="k">常用链接</span><a href="https://scholar.google.com/citations?user=SEYdIMUAAAAJ&amp;hl=en">Google Scholar</a> · <a href="https://github.com/XunhaoLai">GitHub</a> · <a href="mailto:laixunhao@pku.edu.cn">邮箱</a> · <a href="#pubs" data-open="pubs">论文列表 (12)</a> · <a href="#projects" data-open="projects">开源项目 (5)</a>']
    ];
    lines.forEach((ln) => {
      const orig = snap(ln).html;
      for (const [needle, zh] of lineReplace) {
        if (orig.includes(needle)) {
          setHtml(ln, zh, isZh);
          ln.style.display = (isZh && zh === '') ? 'none' : '';
          break;
        }
      }
    });
  }

  function applyPubsIndex(isZh) {
    const v = $('#pubs');
    if (!v) return;
    setAttr(v, 'data-title', '论文列表', isZh);
    mapText(v, '.filter-label', ['年份', '主题'], isZh);
    setText($('#filters button[data-year="all"]'), '全部', isZh);
    setText($('#topic-filters button[data-topic="all"]'), '全部', isZh);
    setText($('#topic-filters button[data-topic="attention"]'), '注意力', isZh);
    setText($('#topic-filters button[data-topic="systems"]'), '系统', isZh);
    setText($('#topic-filters button[data-topic="models"]'), '基础模型', isZh);
    setText($('#topic-filters button[data-topic="training"]'), '训练', isZh);

    const hooks = {
      treemsa: '以 Heavy-First 容量感知打包、扫描均衡分级上下文并行与预编译紧凑掩码索引算子消除长上下文智能体 RL 中的前缀重复计算。',
      mgraph: '采用“先静态编译全 Rank 执行依赖图、再按语义绑定多层监控”架构，在高达 100K GPU 规模上统一观测、根因诊断与保间隙性能仿真。',
      msa2: '面向现代 GPU 算力屋顶线与 SSD 卸载，全栈协同设计 Shared-KV MQA、无指数多头索引、4× Softmax Pool 压缩、双层前瞻与 MagiSparse 上下文并行。',
      mflashkv: '通过端到端训练的双层前瞻、4 KiB 页对齐 KV、全局精确 LRU 缓存规划与 GPU 驱动 RDMA–NVMe 引擎，将池化 NVMe SSD 变为 HBM 级 KV 层。',
      m4: '2.74T 总参 / 66B 激活的原生多模态 1M 上下文 MoE 模型，融合 MSA2 + MFlashKV 固态盘卸载与 Scale-Out → MOPD Scale-In 强化学习，适配异构算力集群。',
      msa: '与 GQA 深度协同的原生可训练双分支块稀疏注意力，在 1M 上下文下将单 token 注意力计算量降低 28.4×，驱动 MiniMax-M3。',
      rla: '以预测—校正视角重构线性注意力，引入辅助残差拟合循环状态（RLA 与 RDN），在严格 O(N) 复杂度下显著增强长距联想召回。',
      flexprefill: '免训练的上下文感知稀疏预填充机制，在线通过 Jensen–Shannon 散度切换注意力头稀疏模式，并按累积注意力权重动态分配算力预算。',
      m2: '229.9B 总参 / 9.8B 激活的细粒度 MoE 系列，结合可执行工作区智能体数据与 Forge RL，以极小激活参数匹敌前沿大模型软件工程能力。',
      pma: '在稠密与百亿/千亿 MoE 预训练中系统证明：合并恒定学习率阶段的权重检查点即可零开销复现退火增益，并准确预测最终衰减效果。',
      fira: '保持低秩优化器显存占用的同时，通过范数缩放将自适应步长迁移至正交梯度分量，并结合相对范数增长限幅器恢复全秩权重更新。',
      seed15: '紧凑型 20B 激活 / 200B 总参 MoE 推理模型，通过大规模强化学习在 AIME 2024 达 86.7、Codeforces 达 55.0、GPQA Diamond 达 77.3。'
    };
    const stats = {
      treemsa: ['<b>25–83%</b> 训练 token 缩减', '<b>1.4–2.5×</b> M4 RL 单步', '<b>3.09×</b> MSA2 索引器', '<b>−77%</b> 跨节点流量'],
      mgraph: ['<b>&gt;15%</b> 有效 TFLOPs', '<b>&lt;0.1%</b> 线上开销', '<b>100K GPU</b> 仅 7.4 MB', '<b>~1.9 pp</b> 仿真 MAE'],
      msa2: ['<b>4×</b> KV 显存缩减', '<b>4.48×</b> FP8 预填充', '<b>8.00×</b> FP8 解码', '<b>−85.3%</b> CP 网卡峰值'],
      mflashkv: ['<b>1.5–1.8×</b> 对比 Janus', '<b>−48–52%</b> TPOT 延迟', '<b>53.8K tok/s</b> @ ≤25ms', '<b>0.8%</b> 读停顿占比'],
      m4: ['<b>2.74T / 66B</b> MoE', '<b>1M</b> 上下文', '<b>1,589 tps/卡</b> 950DT', '<b>28</b> RL 专家 → MOPD'],
      msa: ['<b>28.4×</b> FLOPs 缩减 @ 1M', '<b>128-tok</b> GQA 块', '驱动 <b>M3 (~428B)</b>'],
      rla: ['<b>O(N)</b> 时间与显存', '<b>RLA / RDN</b> 双状态', '自适应 <b>α, β, γ</b> + 截断'],
      flexprefill: ['<b>免训练</b> 即插即用', '<b>JSD</b> 在线模式切换', '动态 <b>γ</b> 预算分配'],
      m2: ['<b>9.8B</b> 激活 / 229.9B', '<b>56.2</b> SWE-Bench Pro', '<b>256</b> 专家 · 192K 上下文'],
      pma: ['验证至 <b>100B+</b> MoE', '<b>恒定 LR</b> 权重合并', '零开销退火预测代理'],
      fira: ['<b>全秩</b> 权重更新', '<b>低秩</b> 优化器显存', '即插即用替代'],
      seed15: ['<b>20B / 200B</b> MoE', '<b>86.7</b> AIME \'24', '<b>77.3</b> GPQA', '<b>39.9</b> ARC-AGI']
    };
    $$('.pub-card', v).forEach((card) => {
      const slug = card.dataset.slug;
      if (hooks[slug]) setText($('.pub-hook', card), hooks[slug], isZh);
      if (stats[slug]) mapHtml(card, '.pub-stats .badge--stat', stats[slug], isZh);
    });
  }

  function applyPaperTreemsa(isZh) {
    const v = $('#paper-treemsa');
    if (!v) return;
    setHtml($('.post-tldr p', v), '在真实的多轮智能体强化学习（Agent RL）采样中，重分词、上下文管理裁剪与失败重试会导致交互历史不断分叉，破坏简单的完整前缀合并，迫使训练更新在多次调用间反复重算漫长的公共前缀。<strong>Tree-MSA</strong> 通过<strong>Heavy-First 容量感知打包</strong>、带双分支通信重叠的<strong>扫描均衡分级上下文并行</strong>以及<strong>预编译紧凑掩码索引算子</strong>，将 <a href="#paper-msa" data-open="paper:msa">MSA</a> / <a href="#paper-msa2" data-open="paper:msa2">MSA2</a> 完整拓展至展平前缀树——在代表性负载上削减 <strong>25–83%</strong> 训练 token，在 192K MiniMax-M3.1 RL 训练中保持完全一致的 reward 曲线并加速 <strong>1.31×</strong>（后期单步达 <strong>1.77×</strong>），并在 512K–1M 上下文的 MiniMax-M4 后训练中实现 <strong>1.4×–2.5×</strong> 单步加速。', isZh);
    mapText(v, '.kpi-lbl', ['训练 Token 缩减', 'M4 后训练单步加速', 'MSA2 索引器前向加速', '跨节点历史流量'], isZh);
    mapText(v, '.kpi-sub', ['覆盖 8 类生产智能体 RL 负载', '512K–1M 上下文 · M3.1 1.31×（峰值 1.77×）', 'CP=64 / 512K · 重分词达 4.41×', '纯通信 −45–58% · 索引耗时 −40%'], isZh);
    mapHtml(v, '.cap', [
      '<b>图 1</b> 树掩码规划与紧凑位掩码归约——祖先 Tile 无掩码计算、兄弟分支跳过，部分 Tile 按累加器顺序解包预编译位掩码为线程谓词<span class="js-only"> — 点击放大</span>',
      '<b>图 2</b> 192K MiniMax-M3.1 在 AutomationBench 上的端到端 RL 训练——Reward 曲线完全重合（左），总训练耗时加速 1.31×（11,366 s → 8,703 s）且后期单步达 1.77×（右）<span class="js-only"> — 点击放大</span>',
      '<b>图 3</b> 行容量 <code>M = 7</code> 块下的容量感知打包——Heavy-First 顺序优先聚拢主干及其深分支，将存储块数从 11 降至 9 并大幅降低祖先复制<span class="js-only"> — 点击放大</span>',
      '<b>图 4</b> 前向与反向双分支计算—通信重叠——Index K 与 Main KV 交换及梯度归约与另一分支的独立计算并行掩盖<span class="js-only"> — 点击放大</span>',
      '<b>图 5</b> CP = 16（192K）跨节点历史传输量——节点级请求合并将单卡跨节点峰值从 <code>98K</code> 压至 <code>12K</code> token（前缀树 −77%，因果序列 −88%）<span class="js-only"> — 点击放大</span>'
    ], isZh);

    const lab = $('#treemsa-lab');
    if (lab) {
      setText($('.viz-title', lab), '交互实验室 · Tree-MSA 三层系统协同', isZh);
      setText($('.viz-sub', lab), '探索前缀树打包、扫描均衡 CP 与紧凑掩码算子 · 一键对比基线', isZh);
      mapText(lab, '.viz-tabs .viz-btn', ['1. Heavy-First 打包', '2. 扫描均衡 CP', '3. 紧凑掩码索引器'], isZh);
    }

    mapHtml(v, '.post-sec h2', [
      '1 · 为何多轮智能体 RL 会破坏完整前缀合并',
      '2 · Heavy-First 容量感知打包 <button class="sec-jump js-only" type="button" data-viz-jump="packing" data-viz-target="treemsa-lab">在实验室中查看 ↑</button>',
      '3 · 树感知上下文并行与双分支重叠 <button class="sec-jump js-only" type="button" data-viz-jump="cp" data-viz-target="treemsa-lab">在实验室中查看 ↑</button>',
      '4 · 预编译 Tile 掩码与零改动稀疏算子 <button class="sec-jump js-only" type="button" data-viz-jump="kernel" data-viz-target="treemsa-lab">在实验室中查看 ↑</button>',
      '核心组件消融与收益总览'
    ], isZh);

    mapHtml(v, '.post-sec > p', [
      '朴素的完整前缀合并（Full-Prefix Merging）仅在第 <code>t + 1</code> 轮逐 token 严格包含第 <code>t</code> 轮时才成立。而在生产级智能体框架中，以下三类常见行为会频繁打破包含关系，导致数百轮的长交互历史被迫反复重算：',
      '训练输入行需要固定容量上限 <code>M</code> 以约束激活显存。当一棵轨迹树超过 <code>M</code> 时，必须切分为若干自包含单元并复制跨行所需的公共祖先。按调用<strong>插入顺序</strong>遍历会用早期废弃分支填满首行并切裂深主干（在上下文管理树上复制率高达 <strong>31.3%</strong> / 104K token）；<strong>最深路径优先（Deepest-first）</strong>在裁剪前废弃分支比后续单条路径更深时同样失效（<strong>14.2%</strong> / 47K token）。',
      'Tree-MSA 提出 <strong>Heavy-First</strong> 深度优先遍历——优先访问总块数最大的子树，把持续增长的多分支主体紧密打包在同一行，仅将靠根部的短分支分出。在上下文管理树上，Heavy-First 将前缀复制率大幅压降至 <strong>4.3%</strong>（14K token），且每个单元保留完整根到叶路径，无需跨微批传递任何状态。',
      '展平前缀树后，传统因果 CP 的核心假设失效：物理位置靠后的查询可能位于短分支上，其可见历史 <code>|ℋ(q)|</code> 很小。基于 MagiAttention 与 <a href="#paper-msa2" data-open="paper:msa2">MagiSparse</a>，Tree-MSA 直接依据执行前确定的路径掩码构建三项树感知 CP 原语：',
      '如果在每层 Transformer 内部逐一判定每个查询—键对是否落在非连续可见区间内，分支判断开销会拖垮索引器。Tree-MSA 在微批级执行一次规划并在所有层复用：将查询—键执行 Tile 分类为 <strong>Full</strong>（无掩码直接归约）、<strong>Empty</strong>（整块跳过）与 <strong>Partial</strong>（按每个线程得分累加器顺序直接打包可见性比特）。算子内部仅需解码紧凑位为布尔谓词——在 CP = 64 / 512K 上使 MSA2 索引器前向加速 <strong>3.09×</strong>（重分词 <strong>4.41×</strong>、上下文压缩 <strong>2.49×</strong>、图像裁剪 <strong>1.71×</strong>）。得益于块对齐布局，选出的物理块 ID 可直接送入零修改的 MSA / MSA2 主稀疏注意力与 KL 反向算子。'
    ], isZh);

    mapHtml(v, '.note-list li', [
      '<b>重分词（Re-Tokenization）：</b>对话经文本 API 与模板重新编码时发生 BPE 切分变化或 Unicode 归一化，在回复尾部附近产生分叉（在科学计算与终端工程中可削减高达 <strong>68.5–72.7%</strong> 的冗余 token）。',
      '<b>上下文管理（Context Management）：</b>滑动窗口裁剪旧截图、压缩早期工具输出或思考过程，在轨迹较早期分叉（在计算机操作任务中削减 <strong>22.1%</strong> 的 token）。',
      '<b>重试与改写（Retries &amp; Rewrites）：</b>校验失败回滚、请求重试及框架对工具参数的规范化产生兄弟后缀（在深度研究与漏洞审计中贡献 <strong>12.0–28.5%</strong> 缩减）。',
      '<b>严格数学梯度等价：</b>Tree-MSA 构建与 MSA 块边界对齐的前缀树（MSA <code>B = 128</code>、MSA2 <code>B = 16</code>），将各调用响应位置的策略损失聚合至共享节点，在单次前反向传播中恢复严格等价的损失与梯度，且无需改动任何推理服务或智能体模板。',
      '<b>扫描均衡（Scan-Balanced）负载分配：</b>主分支每个 token 仅计算固定 Top-k 块，因此等 token 数已天然均衡主注意力与激活显存。Tree-MSA 按路径掩码计算各分块的精确可见扫描量 <code>W(C) = Σ<sub>q∈C</sub> |ℋ(q)|</code>，降序贪心分配给当前最轻载 GPU——将前缀树索引器最大/均值比从 <strong>1.65 降至 1.05</strong>（因果序列 <strong>1.88 → 1.13</strong>），索引器耗时缩短约 <strong>40%</strong>。',
      '<b>分级跨节点 / 节点内历史交换：</b>均衡分配会将树上各段分散至不同节点，直传会导致同节点多卡重复跨机拉取共享祖先。按目标节点去重合并请求、每段跨机仅传一次再经节点内高速互联分发，将前缀树跨节点历史削减 <strong>77%</strong>（<code>661K → 155K</code> token，单卡峰值 <code>98K → 12K</code>），因果序列削减 <strong>88%</strong>，纯通信耗时下降 <strong>45–58%</strong>。',
      '<b>双分支计算—通信重叠：</b>采用不抢占计算 SM 的单边传输，前向将 Index K 交换与主分支 Q/K/V 投影重叠、Main KV 交换与索引器 Top-k 打分重叠；反向对称掩盖激活重算拉取以及 <code>dKV</code> / <code>dK</code> 梯度归约，使剩余通信几乎被完全隐藏。'
    ], isZh);

    const barCard = $('.bar-card', v);
    if (barCard) {
      setHtml($('.bar-card-title', barCard), '<span>8 类生产智能体 RL 负载的前缀共享 Token 缩减比例</span><span>占完整前缀合并后 token 的百分比</span>', isZh);
      mapText(barCard, '.bar-lbl', ['科学计算', '终端工程', '代码库调试', '漏洞审计', '深度研究', '企业工作流', '计算机操作', '日志排查'], isZh);
      mapText(barCard, '.bar-val', ['83.4%（103 轮）', '76.6%（111 轮）', '66.5%（170 轮）', '64.6%（76 轮）', '54.8%（176 轮）', '52.9%（21 轮）', '32.5%（128 轮）', '24.7%（118 轮）'], isZh);
    }

    const tbl = $('.post-table', v);
    if (tbl) {
      mapText(tbl, 'thead th', ['系统阶段', '基线方案', 'Tree-MSA 设计', '实测收益'], isZh);
      mapHtml(tbl, 'tbody tr', [
        '<td>容量感知打包</td><td>插入序 (31.3%) / 最深序 (14.2%)</td><td class="hi">Heavy-First 子树优先 DFS</td><td>上下文管理树复制率降至 4.3%（14K tok）</td>',
        '<td>CP 扫描均衡</td><td>连续切分（Max/mean 1.65）</td><td class="hi">按 W(C) 降序扫描均衡分配</td><td>Max/mean 降至 1.05 · 索引耗时 −40%</td>',
        '<td>CP 历史交换</td><td>跨机 GPU 直传（661K / 1,311K）</td><td class="hi">节点级合并分级交换</td><td>跨节点流量 −77% / −88% · 通信 −45–58%</td>',
        '<td>MSA2 索引器 (CP=64)</td><td>展开路径重算（1.00×）</td><td class="hi">预编译紧凑掩码 Tile 算子</td><td>整体加速 3.09× · 重分词达 4.41×</td>',
        '<td>端到端 RL 训练</td><td>完整前缀合并（11,366 s）</td><td class="hi">Forge 集成 Tree-MSA（8,703 s）</td><td>M3.1 1.31×（峰值 1.77×）· M4 1.4–2.5×</td>'
      ], isZh);
    }
  }

  function applyPaperMgraph(isZh) {
    const v = $('#paper-mgraph');
    if (!v) return;
    setHtml($('.post-tldr p', v), '在数万卡规模的大模型训练中，单张 GPU 降频或单台主机 CPU 中断风暴会沿集合通信与流水线级联放大，表现为大面积通信变慢与流水线气泡。<strong>MGraph</strong> 坚持“<strong>先静态编译结构，再按需绑定耗时</strong>”：通过对称 Rank 模板复用在执行前编译全 Rank 依赖图（<strong>100K GPU / 276.7M 节点仅需 41.8 s、7.4 MB</strong>），以 <strong>&lt;0.1%</strong> 线上采样开销绑定多层监控，并基于同一计时模型打通<strong>性能观测</strong>、<strong>根因诊断</strong>与<strong>保间隙仿真</strong>——驱动生产环境单卡有效 TFLOPs 累计提升 <strong>&gt;15%</strong>。', isZh);
    mapText(v, '.kpi-lbl', ['单卡有效 TFLOPs 提升', '100K GPU 全 Rank 图体积', '部署前仿真平均绝对误差', '生产端到端采样开销'], isZh);
    mapText(v, '.kpi-sub', ['4 项独立量化优化合计 ~16%', '276.7M 节点 · 41.8 s 编译（无复用 46.4 GB）', '5/5 方向全中（含过滤零收益 Job B）', '670×–7,000× 剪枝 · 5.7–44.0 s 定位'], isZh);
    mapHtml(v, '.cap', [
      '<b>图 1</b> MGraph 系统总架构——静态编译全 Rank 依赖拓扑，逐采样步按语义绑定多层遥测，并在同一计时模型上闭环驱动观测、诊断与仿真<span class="js-only"> — 点击放大</span>',
      '<b>图 2</b> 为何单卡时间线极具误导性——rank 0 的专家 MLP 降频会拉长 rank 1–3 的 Combine 屏障等待并在下游 rank 4 诱发流水线气泡<span class="js-only"> — 点击放大</span>',
      '<b>图 3</b> <code>OperationIR</code> 中的五类等待机制——四类有向依赖边加上拆分屏障等待与真实通信主体的集合通信汇合（Collective Rendezvous）组约束<span class="js-only"> — 点击放大</span>',
      '<b>图 4</b> 三步根因诊断流程——在集合通信屏障处跳过等待者直跳最晚到达者，结合同阶段 Peer 偏差（<code>Δd</code>、<code>Δg</code>）按根因占比排序故障机器<span class="js-only"> — 点击放大</span>',
      '<b>图 5</b> 两次线上生产故障证据画像对比——时间形态（<code>Δd</code> vs <code>Δg</code>）与空间分布（单卡 vs 整机全卡）清晰区分 GPU 降频与主机 ECC 中断风暴<span class="js-only"> — 点击放大</span>',
      '<b>图 6</b> 跨集合通信屏障的保间隙回放——加速非关键路径算子 <code>C</code> 会被屏障等待吸收（零收益），唯有缩短关键路径算子 <code>B</code> 才能提前汇合并缩短步时<span class="js-only"> — 点击放大</span>'
    ], isZh);

    const lab = $('#mgraph-lab');
    if (lab) {
      setText($('.viz-title', lab), '交互实验室 · MGraph 多层依赖图引擎', isZh);
      setText($('.viz-sub', lab), '探索静态图编译、故障反向回溯与保间隙仿真 · 一键对比基线', isZh);
      mapText(lab, '.viz-tabs .viz-btn', ['1. 静态编译与计时模型', '2. 根因回溯诊断', '3. 保间隙仿真回放'], isZh);
    }

    mapHtml(v, '.post-sec h2', [
      '1 · 先编译后绑定的多层依赖图与模板复用 <button class="sec-jump js-only" type="button" data-viz-jump="compile" data-viz-target="mgraph-lab">在实验室中查看 ↑</button>',
      '2 · 统一依赖计时模型与性能观测',
      '3 · 根因诊断：区分 GPU 执行变慢与主机发射停顿 <button class="sec-jump js-only" type="button" data-viz-jump="diag" data-viz-target="mgraph-lab">在实验室中查看 ↑</button>',
      '4 · 保间隙对称仿真与生产落地成效 <button class="sec-jump js-only" type="button" data-viz-jump="sim" data-viz-target="mgraph-lab">在实验室中查看 ↑</button>',
      '全 Rank 依赖图编译耗时与存储扩展性'
    ], isZh);

    mapHtml(v, '.post-sec > p', [
      '在 Combined 1F1B 多流交织执行下，直接从运行时时间戳反推依赖关系极易出错：无关算子紧邻运行而真实因果边跨越流与卡，哪怕丢一条事件或出现亚毫秒时钟偏移都会导致图断链。MGraph 通过从训练配置与声明式算子定义静态编译三层 IR，将拓扑结构与运行时遥测彻底解耦：',
      '三大上层能力共享同一套代数计时法则：每个节点 <code>v</code> 的开始时刻为 <code>s<sub>v</sub> = r<sub>v</sub> + g<sub>v</sub></code>（依赖就绪时间 <code>r<sub>v</sub></code> 加上主机发射/调度 <strong>Start Gap</strong> <code>g<sub>v</sub></code>），结束时刻为 <code>e<sub>v</sub> = s<sub>v</sub> + d<sub>v</sub></code>，全步耗时即 <code>T<sub>end</sub> = max<sub>C</sub> Σ<sub>v∈C</sub> (d<sub>v</sub> + g<sub>v</sub>)</code>。对任意同步集合通信组 <code>K</code>，组汇合时刻 <code>ρ<sub>K</sub> = max<sub>p∈K</sub> s<sub>p</sub></code> 将每张卡的局部耗时清晰拆分为<strong>屏障等待</strong>（<code>w<sub>p</sub> = ρ<sub>K</sub> − s<sub>p</sub></code>）与真实<strong>通信主体</strong>（<code>c<sub>p</sub> = e<sub>p</sub> − ρ<sub>K</sub></code>）。',
      '基于这份不可变执行实例 <code>X</code>，只读观测 Pass 可将流水线气泡拆解为理论气泡（<code>B<sub>theo</sub></code>）、阶段/副本失衡气泡（<code>B<sub>imb</sub></code>）与架构残差（<code>B<sub>arch</sub></code>）；提取 OperationIR 关键路径 <code>P</code>、各算子占比 <code>φ<sub>k</sub></code> 与基于 Tukey 上界的尾延迟收益界 <code>Ω<sub>P</sub></code>；并结合负载—耗时相关性区分路由不均与底层算子异常。',
      '当线上任务突发降速时，MGraph 从 <code>T<sub>end</sub></code> 沿活跃依赖边反向回溯——每遇集合通信即跳过提前到达的等待卡，直接跳转至最晚进入汇合的卡 <code>K<sub>late</sub></code>——将数百万至数千万节点按 <strong>670×–7,000×</strong> 剪枝为紧凑阻塞子图 <code>ℬ</code>，并与同 PP 阶段同一步内的对称 Peer 对比，无需历史健康基线即可分离执行耗时超额 <code>Δd<sub>v</sub></code> 与启动间隙超额 <code>Δg<sub>v</sub></code>：',
      '在修改万卡训练代码或下线节点之前，MGraph 直接在实测执行实例 <code>X</code> 上通过写时复制（Copy-on-Write）按拓扑序前向回放候选改动。三项核心回放机制杜绝了常见预测失真：（1）<strong>集合通信汇合重算</strong>在各卡到达时间变化时动态更新屏障等待（去掉它会将 MoE 负载均衡误判为 <strong>−0.83%</strong> 变慢，并把注意力反向拆分高估 <strong>4.8×</strong>）；（2）<strong>Start Gap 保留</strong>维持实测主机发射延迟 <code>g<sub>v</sub></code> 而非当作免费空隙抹除（去掉它会把 MoE 均衡收益高估 <strong>1.6×</strong>）；（3）<strong>对称 A/B 实验</strong>让基线与候选分支从同一预备图改写 <code>Φ<sub>S</sub>(X)</code> 分叉，一阶抵消结构改写引入的回放偏差。'
    ], isZh);

    mapHtml(v, '.note-list li', [
      '<b>三层联动 IR：</b><code>PipelineIR</code> 建模调度单元（前/反向或 <code>F5·B2</code> 融合单元）；<code>OperationIR</code> 展开至模块级算子，由生产常驻的 <code>EventTracker</code> 采集（每采样步 ~0.6%）；<code>KernelIR</code> 由 <code>KernelTracker</code>（采集态 0.38%）按需补采底层 GPU Kernel 与主机调用栈，并通过提交序归属精准挂载。',
      '<b>五类等待机制：</b>以四类带类型有向边显式刻画<em>卡内数据流</em>、<em>同流顺序</em>、<em>跨流事件等待</em>与<em>跨卡 PP 传输</em>，并将 EP/CP/TP/DP 同步集合通信抽象为紧凑的<strong>集合通信汇合</strong>组约束，避免构造稠密两两全连接边。',
      '<b>对称 Rank 模板复用与跨层对齐：</b>同一 PP 阶段内的对称副本共用同一份编译模板——存储模板数仅等于 <code>PP</code> 度（将 100K GPU 图存储从约 <strong>46.4 GB 压缩至 7.4 MB</strong>）。多卡时间戳对齐至速率校正共享时钟（噪声下限 ~0.38 ms），缺失记录保留为显式未解析属性而不破坏图结构。',
      '<b>故障 A — 单卡降频（40 s → 150 s，百卡级任务）：</b>回溯将 <strong>2.23M → 3,342</strong> 节点剪枝（0.15%），1,709 个根因节点中 <strong>99.5%</strong> 聚焦于单卡 <code>r<sub>A</sub></code>，延迟约 <strong>95%</strong> 来自 <code>Δd<sub>v</sub></code>（MLP 斜率 <strong>1.49 vs 0.19 ms/1K tok</strong>，剔除 <code>r<sub>A</sub></code> 后阶段负载拟合 <code>R²</code> 从 0.05 恢复至 0.94）。',
      '<b>故障 B — 整机主机 CPU 中断风暴（30 s → 80 s，千卡级任务）：</b>回溯将 <strong>30.78M → 4,426</strong> 节点剪枝（0.014%），1,600 个根因节点中 <strong>99.4%</strong> 覆盖单台服务器全部 GPU，约 <strong>75%</strong> 来自 <code>Δg<sub>v</sub></code>。尤为典型的是 <code>r<sub>B1</sub></code> 的 Combine 反向发射晚了 <strong>+1,431.9 ms</strong>，自身执行耗时反而比 Peer <strong>短 104.3 ms</strong>（纯耗时监控漏报 39.1% 根因且彻底误判）。硬件核查证实为内存 ECC 中断风暴打满主机 CPU。',
      '<b>灵敏度与交互时延：</b>在受控单卡锁频注入（导致 <strong>2.4%–126.0%</strong> 慢化）中，MGraph 每次都将降频主机排在首位（根因占比 80–100%）。生产端到端诊断仅需 <strong>5.7–44.0 s</strong>（对比无回溯全图扫描的 2.6 小时）。'
    ], isZh);

    const barCard = $('.bar-card', v);
    if (barCard) {
      setHtml($('.bar-card-title', barCard), '<span>MGraph 指导落地的生产单卡有效 TFLOPs 量化收益</span><span>单卡有效算力提升（累计 &gt;15%）</span>', isZh);
      mapText(barCard, '.bar-lbl', ['动态 CP 分块布局 (Job D)', '注意力反向提前执行 (Job A)', '注意力反向提前执行 (Job C)', '温控降频缓解', 'MoE 负载均衡'], isZh);
      mapText(barCard, '.bar-val', ['+7.8%（仿真 5.6%）', '+4.6%（仿真 6.4%）', '~+4.0%（仿真 6.3%）', '~+2.6%（增量）', '~+1.0%（仿真 4.3%*）'], isZh);
    }

    const tbl = $('.post-table', v);
    if (tbl) {
      mapText(tbl, 'thead th', ['集群规模', '总图节点数', '单进程编译耗时', 'MGraph 落盘体积', '无模板复用估算'], isZh);
      mapHtml(tbl, 'tbody tr', [
        '<td>~100 GPUs</td><td>0.36 M</td><td>0.2 s</td><td class="hi">1.0 MB</td><td>64 MB</td>',
        '<td>~1,000 GPUs</td><td>5.5 M</td><td>1.4 s</td><td class="hi">3.7 MB</td><td>0.9 GB</td>',
        '<td>10K-GPU 规模</td><td>29.1 M</td><td>4.9 s</td><td class="hi">4.0 MB</td><td>5.4 GB</td>',
        '<td>100K-GPU 规模</td><td>276.7 M</td><td>41.8 s</td><td class="hi">7.4 MB</td><td>46.4 GB（&gt;6,000×）</td>'
      ], isZh);
    }
  }

  function applyPaperMsa2(isZh) {
    const v = $('#paper-msa2');
    if (!v) return;
    setHtml($('.post-tldr p', v), '单纯削减理论 FLOPs 并不能在现代加速器上自动转化为实际加速。MSA2 围绕硬件屋顶线全面重塑前沿稀疏注意力的五大核心组件——<strong>Shared-KV MQA 主分支</strong>、带共享 LSE 校准的<strong>无指数多头索引器</strong>、<strong>4× Softmax Pool</strong> 索引键压缩、面向零停顿卸载的<strong>双层前瞻（2-Layer Lookahead）</strong>以及 <strong>MagiSparse</strong> 上下文并行——相比 M3 将 KV Cache 缩减 <strong>4×</strong>，同时在 FP8 预填充与解码算子上分别达到 MSA 的 <strong>4.48×</strong> 与 <strong>8.00×</strong> TFLOP/s。', isZh);
    mapText(v, '.kpi-lbl', ['KV Cache 缩减', 'FP8 预填充 / 解码 TFLOP/s', '索引器压缩倍率', 'CP 单网卡最坏负载'], isZh);
    mapText(v, '.kpi-sub', ['16 tok × 256 FP8 = 1 个 4 KB SSD 页', '对比 MSA · 3.98× BF16 前向', 'Softmax Pool (C=4) · 零指数计算', 'MagiSparse 三阶段 @ CP=64, 512K'], isZh);
    mapHtml(v, '.cap', [
      '<b>图 1</b> MSA2 端到端架构总览——双层前瞻（左）、Softmax Pool 无指数多头索引分支（中）与 Shared-KV MQA 主分支（右）<span class="js-only"> — 点击放大</span>',
      '<b>图 2</b> BF16 训练（3.98× 前向 / 1.54× 反向）与 FP8 推理（4.48× 预填充 / 8.00× 解码）相对 MSA 的算子 TFLOP/s 对比<span class="js-only"> — 点击放大</span>',
      '<b>图 3</b> 共享跨头 LSE 正则（<code>ℒ<sub>head</sub></code>）的必要性——若仅做单头蒸馏，各头任意偏置 <code>+c<sub>h</sub></code> 会在原始 Max-Max 排序中翻转胜出块<span class="js-only"> — 点击放大</span>',
      '<b>图 4</b> 4× 索引键压缩对比——Softmax Pool 通过可学习探针 <code>q̂</code> 聚焦窗口内显著键以保留峰值分数，而均匀 AvgPool 会稀释关键信号<span class="js-only"> — 点击放大</span>',
      '<b>图 5</b> MagiSparse 分布式上下文并行——基于 <code>fragment_indices</code> 共享前缀复用的零填充均衡分块，以及分级跨节点/节点内 KV 通信<span class="js-only"> — 点击放大</span>'
    ], isZh);

    // 5-pillar lab header & tabs
    const lab = $('#msa2-lab');
    if (lab) {
      setText($('.viz-title', lab), '交互实验室 · MSA2 五大核心组件', isZh);
      setText($('.viz-sub', lab), '切换组件视图 · 一键对比 MSA2 与基线方案', isZh);
      mapText(lab, '.viz-tabs .viz-btn', ['1. 主分支 Main', '2. 索引器 Indexer', '3. 压缩 Compress', '4. 前瞻 Lookahead', '5. MagiSparse 并行'], isZh);
    }

    mapHtml(v, '.post-sec h2', [
      '1 · 主分支（Main）：Shared-KV MQA 与 GPU 算力屋顶线 <button class="sec-jump js-only" type="button" data-viz-jump="main" data-viz-target="msa2-lab">在实验室中查看 ↑</button>',
      '2 · 索引分支（Indexer）：无指数多头打分与共享 LSE 校准 <button class="sec-jump js-only" type="button" data-viz-jump="indexer" data-viz-target="msa2-lab">在实验室中查看 ↑</button>',
      '3 · 键压缩（Compress）：4× Softmax Pool 索引键压缩 <button class="sec-jump js-only" type="button" data-viz-jump="compress" data-viz-target="msa2-lab">在实验室中查看 ↑</button>',
      '4 · 双层前瞻（Lookahead）：跨层异步卸载流水线 <button class="sec-jump js-only" type="button" data-viz-jump="lookahead" data-viz-target="msa2-lab">在实验室中查看 ↑</button>',
      '5 · MagiSparse：零填充上下文并行与三阶段分级通信 <button class="sec-jump js-only" type="button" data-viz-jump="magisparse" data-viz-target="msa2-lab">在实验室中查看 ↑</button>',
      'MSA v1 → MSA2 核心架构演进总览'
    ], isZh);

    mapHtml(v, '.post-sec > p', [
      '在初代基于 GQA 的 <a href="#paper-msa" data-open="paper:msa">MSA</a> 中，每次从显存载入的 KV token 仅在单个查询组内复用，迫使算子采用 128-token 粗粒度块才能填满张量核。在现代 GPU 上，真实注意力吞吐受制于两大屋顶线比率：<strong>矩阵单元算术强度</strong>（<code>F<sub>MMA</sub> / IO ∝ G</code>）与 <strong>MMA-指数运算比</strong>（<code>F<sub>MMA</sub> / N<sub>exp</sub> = 2(d<sub>h</sub> + d<sub>v</sub>)</code>），因为特殊功能单元（SFU）的指数运算吞吐远落后于张量核。',
      '由于索引分支需要扫描全部历史位置，在索引打分上执行指数或 Softmax 会重新引入 SFU 瓶颈。MSA2 采用 <code>H<sub>I</sub> = 16</code> 个索引查询头（<code>d<sub>I</sub> = 128</code>）共享单个索引键头，直接通过低精度矩阵乘加原始 logits 的 <strong>Max-Max 归约</strong>（<code>max<sub>h</sub> max<sub>j</sub> s<sub>h,j</sub></code>）给块打分——推理全程零指数运算。',
      '然而，如果每个索引头仅用各自独立的对数和指数（<code>L<sub>h</sub></code>）做 KL 蒸馏，各头 logits 可相差任意常数偏置 <code>+c<sub>h</sub></code>：Softmax 会抵消该偏置使单头 KL 看似收敛，但跨头原始 <code>max<sub>h</sub></code> 会错误选中高偏置头而非真正高概率的块。MSA2 引入共享跨头归一化项 <code>L̄</code> 的联合目标（<code>ℒ<sub>distill</sub> + ℒ<sub>head</sub></code>），将各头原始 logits 校准到同一标尺，使无指数 Max-Max 与 Softmax 排序高度一致。',
      '在 1M 上下文下，扫描未压缩的索引键会占据总预填充耗时的 <strong>66.0%</strong>，使索引器本身成为瓶颈。将每 <code>C = 4</code> 个连续键压缩为 1 个代表向量，可将索引计算与 HBM 索引缓存同步缩减 <strong>4×</strong>；但简单的均匀平均池化（等权 <code>0.25</code>）会在低熵注意力头中抹平尖峰目标键，导致 RULER-32K Multi-Key 召回率从 <strong>81.8%</strong> 暴跌至 <strong>28.2%</strong>。',
      'MSA2 提出 <strong>Softmax Pool</strong>：用轻量可学习探针向量 <code>q̂</code> 对每个 4-token 窗口计算 Softmax 权重并聚合出保留显著峰值的代表键 <code>k̄<sub>g</sub></code>，同时采用窗口级 KL 对齐损失（排除局部块）训练。最终在获得完整 4× 加速的同时保持了顶尖检索精度（RULER-24K MK 达 <strong>99.2%</strong>，优于未压缩基线 98.6%）。',
      '在显存/SSD 卸载解码场景下，若在第 <code>n</code> 层内部才计算 Top-k 索引，索引计算与 KV 传输都会直接卡在关键路径上。MSA2 将索引决策提前两层：第 <code>n</code> 层索引器读取经过梯度截断（detached）的 <code>X′<sub>n−2</sub></code>（MoE 前隐藏状态）并经第 <code>n</code> 层自身的 RMSNorm 归一化，在辅助流上与 <code>MegaMoE<sub>n−2</sub></code> 并行执行，随后发起异步 KV 读取，将全部传输延迟完全隐藏在第 <code>n − 1</code> 层计算期间。由于双层前瞻是端到端训练而非事后猜测，<a href="#paper-mflashkv" data-open="paper:mflashkv">MFlashKV</a> 可直接从池化 SSD 精确拉取 4 KB 页，彻底消除二次纠错读取。',
      '将长上下文稀疏训练扩展到 512K–1M 长度和 <code>CP = 64</code> 张 GPU 时，分布式层面会暴露两大瓶颈：变长因果打包带来严重的计算负载倾斜（或锯齿切分导致的大量无效填充），且朴素 All-Gather 通信会打满前期分块所在节点的跨机网卡。'
    ], isZh);

    mapHtml(v, '.note-list li', [
      '<b>宽头 Shared-KV MQA：</b>扩展至 <code>H<sub>q</sub> = 128</code> 个查询头共享单个 KV 头（<code>H<sub>kv</sub> = 1, d<sub>h</sub> = 256</code>），最大化查询复用率 <code>G</code> 并将 KV Cache 相比 MiniMax-M3 缩减 <strong>4×</strong>。部分 RoPE 仅作用于 64 维键，其余 192 维共享给 K 与 V 且不做旋转——彻底规避 BF16/FP8 逆旋转带来的数值误差。',
      '<b>页对齐细粒度块与算子协同：</b>高查询复用率让稀疏块缩小到 <code>B = 16, k = 128</code>（2,048 token 预算），每个 FP8 块恰好占 <code>4,096 B</code> = 1 个 NVMe SSD 物理页。SM100 算子实现 SFU Softmax 与 MMA Warp 重叠、32 位 <code>FP16 + 块 ID</code> 紧凑 Top-k 打包，以及基于伪累加器 <code>4×FP32</code> 原子布局的确定性反向传播。',
      '<b>零填充最小堆均衡分块与前缀复用：</b>MagiSparse 将变长文档切分并按最小堆与拓扑感知策略分发，使各 CP 卡获得完全均衡的因果计算量且零填充，并通过 <code>fragment_indices</code> 在多个分块间复用共享 KV 前缀。',
      '<b>索引 ↔ 主分支双向通信计算重叠：</b>在前向与反向传播中，索引键通信与主分支投影并行掩盖，而选中的 Top-k KV 传输则与索引器计算并行掩盖。',
      '<b>因果掩码裁剪 + 二阶段节点聚合 + 三阶段节点内预均衡：</b>变长因果裁剪在 CP=64 (512K) 下先将 KV 通信总量削减 <strong>68.7%</strong>；二阶段节点级去重聚合再削减跨节点流量 <strong>77.2%</strong>（<code>135.8K → 31.0K</code> token），单网卡峰值发送量下降 <strong>80.8%</strong>（<code>266.9K → 51.4K</code>）；三阶段节点内预均衡进一步将最坏单网卡发送压至 <strong>39.2K</strong>（较直传下降 <strong>−85.3%</strong>）。'
    ], isZh);

    const barCard = $('.bar-card', v);
    if (barCard) {
      setHtml($('.bar-card-title', barCard), '<span>CP = 64（512K 上下文）· 单网卡最坏跨节点 KV 发送量</span><span>tokens / 层</span>', isZh);
      mapText(barCard, '.bar-lbl', ['直传 All-Gather', '二阶段节点聚合', '三阶段节点内预均衡'], isZh);
    }

    const tbl = $('.post-table', v);
    if (tbl) {
      mapText(tbl, 'thead th', ['核心组件', 'MSA v1 (M3)', 'MSA2 (M4)', '硬件与系统收益'], isZh);
      mapHtml(tbl, 'tbody tr', [
        '<td>主分支 Main</td><td>GQA · K/V 分离存储</td><td class="hi">Shared-KV MQA (H<sub>q</sub>=128, d<sub>h</sub>=256)</td><td>更高 MMA 算术强度 · KV 缩减 4×</td>',
        '<td>稀疏块粒度</td><td>128 tokens / 组</td><td class="hi">16 tokens (k=128 → 2,048 tok)</td><td>1 块 = 4 KB FP8 = 1 个 SSD 页</td>',
        '<td>索引分支 Indexer</td><td>每组 1 头</td><td class="hi">16 头 · 无指数 Max-Max + 共享 L̄</td><td>零 SFU 指数开销 · 跨头排序校准</td>',
        '<td>索引键压缩</td><td>全长存储与扫描</td><td class="hi">4× Softmax Pool（探针 q̂）</td><td>索引算力与显存降 4× · 99.2% MK</td>',
        '<td>解码卸载</td><td>关键路径同步拉取</td><td class="hi">双层前瞻（X′<sub>n−2</sub>）</td><td>经 MFlashKV 实现零停顿精确 SSD 预取</td>',
        '<td>上下文并行</td><td>常规 CP Gather</td><td class="hi">MagiSparse（零填充 + 三阶段分级）</td><td>CP=64 512K 单网卡峰值降 −85.3%</td>'
      ], isZh);
    }
  }

  function applyPaperMflashkv(isZh) {
    const v = $('#paper-mflashkv');
    if (!v) return;
    setHtml($('.post-tldr p', v), 'MFlashKV 通过将 <a href="#paper-msa2" data-open="paper:msa2">MSA2</a> 与池化 NVMe 固态盘深度协同，在 3T 级稀疏注意力推理中彻底省去主机 DRAM KV 缓存层。结合端到端训练的双层前瞻、4 KiB SSD 页对齐 KV 块、全局精确 LRU 显存池，以及面向 CUDA SM90+ 与昇腾 950 的 GPU 驱动两阶段 <code>issue</code>/<code>finish</code> RDMA–NVMe 引擎（零远端 CPU 介入、无常驻 GPU 轮询 Warp），在 MiniMax-M4 上于 ≤25 ms TPOT 约束下实现 <strong>53.8K tok/s</strong>——达全 HBM 方案的 <strong>1.39×</strong>、Janus 的 <strong>1.5–1.8×</strong>。', isZh);
    mapText(v, '.kpi-lbl', ['≤25 ms TPOT 下解码吞吐', '对比 Janus 吞吐提升', '解码读停顿占比', 'GPU 4K 随机读 IOPS'], isZh);
    mapText(v, '.kpi-sub', ['1.39× 全 HBM · 1.25× DRAM 卸载', '中位 TPOT 延迟降低 48–52%', '对比 Janus 23.4% @ 1,152 并发会话', '对比 20.6 MIOPS（打满 42.4 个 CPU 核）'], isZh);
    mapHtml(v, '.cap', [
      '<b>图 1</b> MFlashKV 端到端系统架构——双层前瞻、全局精确 LRU 缓存规划器与 GPU 驱动 I/O 引擎直接从池化 NVMe SSD 流式读取 4 KiB 页<span class="js-only"> — 点击放大</span>',
      '<b>图 2</b> 两阶段分离 <code>issue</code> / <code>finish</code> RDMA–NVMe 协议——GPU 直接跨网络写入 NVMe SQE 并按响门铃，绕过远端存储 CPU 且无需常驻轮询核<span class="js-only"> — 点击放大</span>'
    ], isZh);

    const vc = $('.viz-card', v);
    if (vc) {
      setText($('.viz-title', vc), '交互仿真 · RDMA–NVMe 两阶段分离 I/O', isZh);
      setText($('.viz-sub', vc), '4 硬件泳道时序 · 推理 GPU · RDMA 网卡 · NVMe SQ/CQ · NVMe SSD', isZh);
      mapText(vc, '.viz-seg .viz-btn', ['MFlashKV（两阶段分离）', 'Janus（推测预取 d=1）'], isZh);
    }

    mapHtml(v, '.post-sec h2', [
      '为何主机 DRAM 卸载与推测式 SSD 预取撞上瓶颈',
      '三层模型—存储全栈协同设计',
      '长程智能体任务精度保持'
    ], isZh);

    mapHtml(v, '.post-sec > p', [
      '在 <a href="#paper-m4" data-open="paper:m4">MiniMax-M4</a> 这类 3T 级稀疏 MoE 模型上，权重本身已占据绝大部分加速器 HBM，若把完整 KV 历史留在片上将严重限制并发会话数。增加主机 DRAM 缓存层会推高硬件 BOM 成本并触发 PCIe 带宽争用，而直接挂接传统 SSD 卸载又会遭遇三重墙：（1）未对齐的 KV 布局引发严重 NVMe 读放大；（2）事后推测式预取（如 Janus）中位误判率达 <strong>12.4–18%</strong>（最差层高达 <strong>54%</strong>），被迫执行第二遍精确索引并在关键路径阻塞补读（占解码时间 <strong>23.4%</strong>）；（3）CPU 代理转发 NVMe 请求会在远低于 SSD 阵列带宽时打满 40+ 个主机核心。',
      '在超长上下文代码工程评测（DeepSWE，294K–440K 上下文）中，采用 MFlashKV 训练双层前瞻与 FP4 压缩索引的 MiniMax-M4 取得 <strong>43.48%</strong> 通过率（基线 <strong>40.22%</strong>）——证明模型与存储基础设施的深度协同不仅消除了关键路径 SSD 停顿，也完整保留了前沿智能体的长程推理质量。'
    ], isZh);

    mapHtml(v, '.note-list li', [
      '<b>模型—存储契约（联合 MSA2）：</b>端到端训练的双层前瞻提前一整层确定精确块 ID，实现零推测误判；4× Softmax Pool + FP4 索引将每页索引体积压缩 <strong>14.2×</strong>（<code>4,096 B → 288 B</code>），让全部索引常驻 HBM；16-token Shared-KV MQA 块与 <code>4 KiB</code> NVMe 物理页 1:1 对齐（<code>1 次缓存未命中 = 1 次 SSD 读取</code>）。',
      '<b>全局精确 LRU 显存规划器：</b>用跨全部层与全部并发会话共享的全局精确 LRU 池替代死板的按层静态切分——将最差层命中率从 <strong>85.2% 提升至 89.3%</strong>，最繁忙层 SSD 读取量减少 <strong>30%</strong>，并结合预填充尾部 Top-k 并集预热让第 0 步解码即处于热态。',
      '<b>零 CPU 两阶段 <code>issue</code> / <code>finish</code> 引擎：</b>在 <strong>CUDA SM90+</strong>（基于 RoCEv2 的 DOCA GPUNetIO）与 <strong>昇腾 950 AIV</strong>（UDMA/URMA）上原生实现，直接对接存储端 <code>mflashkv_target.ko</code>。将提交（<code>issue</code>）与回收（<code>finish</code>）拆分在第 <code>ℓ − 1</code> 层计算两侧，无需常驻 GPU 轮询 Warp，完全兼容 CUDA Graph / ACL Graph 录图重放，在零远端存储 CPU 负载下持续输出 <strong>28.2 MIOPS</strong> 4K 随机读性能。'
    ], isZh);

    const barCard = $('.bar-card', v);
    if (barCard) {
      setHtml($('.bar-card-title', barCard), '<span>MiniMax-M4 推理吞吐对比（中位 TPOT ≤ 25 ms）</span><span>tok / s</span>', isZh);
      mapText(barCard, '.bar-lbl', ['MFlashKV（池化 SSD）', 'DRAM 卸载', '全 HBM', 'HiCache'], isZh);
    }
  }

  function applyPaperM4(isZh) {
    const v = $('#paper-m4');
    if (!v) return;
    setHtml($('.post-tldr p', v), 'MiniMax-M4 是面向异构加速器集群打造的开源原生多模态 <strong>2.74T 总参 / 66B 激活 MoE</strong> 模型，原生支持 <strong>1M 上下文</strong>。通过将 <a href="#paper-msa2" data-open="paper:msa2">MSA2</a> 与基于 SSD 的 <a href="#paper-mflashkv" data-open="paper:mflashkv">MFlashKV</a> 及 Scale-Out → Scale-In 强化学习流水线深度结合，M4 推进了开源智能体前沿，同时在昇腾 950DT 上的单卡解码吞吐超越了运行在 GB300 上的更小规模同级模型。', isZh);
    mapText(v, '.kpi-lbl', ['总参数 / 激活参数', '单卡解码吞吐 (950DT)', '原生上下文窗口', 'Scale-Out → MOPD 融合'], isZh);
    mapText(v, '.kpi-sub', ['原生多模态 MoE', '100 tps/用户 · 仅 0.5× GB300 HBM', 'MSA2 + MFlashKV 固态盘卸载', '28 个垂域 RL 专家合一'], isZh);
    mapHtml(v, '.cap', [
      '<b>图 1</b> 开源智能体核心榜单领先表现，以及昇腾 950DT 推理帕累托吞吐曲线（1,589 tps/卡）<span class="js-only"> — 点击放大</span>',
      '<b>图 2</b> 后训练扩展范式：Scale-Out（28 个领域 RL 专家）→ Scale-In（MOPD 多教师在策略蒸馏）→ 持续不饱和的 RL 算力扩展曲线<span class="js-only"> — 点击放大</span>'
    ], isZh);
    mapHtml(v, '.post-sec h2', ['算力与 RL 扩展的双重约束', '模型—系统—硬件全栈协同'], isZh);
    setHtml($('.post-sec > p', v), '前沿智能体任务同时向显存与算力施压：数万亿参数权重几乎占满 HBM，留给超长 KV Cache 的空间极为有限，且不同加速器在 HBM 容量、带宽和峰值算力上差异显著（昇腾 950DT 的 HBM 容量与带宽仅为 GB300 的 0.5×）。而在后训练侧，若将编程、科研、设计、计算机操作与金融等多个领域的 RL 塞进单一巨型训练循环，迭代效率会迅速成为瓶颈。', isZh);
    mapHtml(v, '.note-list li', [
      '<b>MSA2 + MFlashKV 固态盘卸载：</b>全层采用 <a href="#paper-msa2" data-open="paper:msa2">MSA2</a>，借助双层前瞻与 4 KB FP8 16-token 页对齐块，由 <a href="#paper-mflashkv" data-open="paper:mflashkv">MFlashKV</a> 直接发起无 CPU 介入的本地/远端异步 SSD 读取，将 HBM 占用严格控制在活跃工作集内。',
      '<b>架构与预训练配方：</b>融合 MSA2 与改进 Muon 优化器（自适应更新缩放 + 10 步矩阵正交化）、面向视觉 token 的分块专家选择路由（避免视觉路由坍缩），以及面向图像/视频的 4×/8× 视觉 patch 融合。',
      '<b>Scale-Out → Scale-In 强化学习（MOPD）：</b>依托 <code>MSynth</code> 任务合成在多集群并行训练 <strong>28 个领域专精 RL 专家</strong>，再通过<strong>多教师在策略蒸馏（MOPD）</strong>无损收敛至单一旗舰权重，兼顾全面能力与垂域峰值表现。',
      '<b>国产算力与推理栈：</b>将 RMSNorm、RoPE、FP8 量化与 KV 写入融进 TP GEMM，配合注意力—FFN 分离部署（AFD）、功耗感知调优与 <strong>Fast MegaEngine</strong> 实现高吞吐低延迟服务。'
    ], isZh);
    const vc = $('.viz-card', v);
    if (vc) {
      setText($('.viz-title', vc), '交互图示 · M4 全栈系统流', isZh);
      setText($('.viz-sub', vc), '切换推理存储层级视图与 RL 多专家蒸馏视图', isZh);
      mapText(vc, '.viz-seg .viz-btn', ['推理：MSA2 + MFlashKV', '后训练：Scale-Out → MOPD'], isZh);
    }
  }

  function applyPaperMsa(isZh) {
    const v = $('#paper-msa');
    if (!v) return;
    setHtml($('.post-tldr p', v), 'MSA 将轻量级 KL 蒸馏训练的块选择器直接嵌入分组查询注意力（GQA），在 <strong>1M 上下文下将单 token 注意力计算量降低 28.4×</strong>，在 3T token 预训练轨迹上与全注意力损失几乎完全一致，并成功驱动 ~428B 多模态模型 <strong>MiniMax-M3</strong>。', isZh);
    mapText(v, '.kpi-lbl', ['注意力 FLOPs 缩减', '部署于 MiniMax-M3', '按 GQA 组分块', '3T Token 损失对齐'], isZh);
    mapText(v, '.kpi-sub', ['1M 上下文单 token 计算量', '原生多模态 · 1M 窗口', '各查询组独立 Top-k 选块', '与全注意力曲线难以区分'], isZh);
    mapHtml(v, '.cap', [
      '<b>图 1</b> 32K → 1M 上下文单 token 注意力 FLOPs 扩展曲线：1M 处计算量降低 28.4×<span class="js-only"> — 点击放大</span>',
      '<b>图 2</b> 双分支 GQA 设计——轻量索引分支为每个查询组独立筛选 Top-k 关键 KV 块<span class="js-only"> — 点击放大</span>'
    ], isZh);
    mapHtml(v, '.post-sec h2', ['长上下文扩展的权衡', '双分支 GQA 架构与训练稳定性', '实验核心结论'], isZh);
    mapHtml(v, '.post-sec > p', [
      '智能体编程与网页操作经常将序列长度推向 1M token，使二次复杂度的 Softmax 注意力主导预填充与解码延迟。混合线性/滑窗层会改变全局检索语义，而事后稀疏掩码容易漏掉模型从未学过稀疏路由的关键 token。MSA 探索能否在标准 GQA 上原生植入可训练的块稀疏选择器，同时保持超大规模预训练的稳定性。',
      '由于 Top-k 选块不可微，MSA 利用主分支在选中 token 上的真实注意力分布构建 KL 对齐损失，将索引分支训练为纯粹的高精度选择器；同时对索引器输入做梯度截断（stop-gradient），避免辅助损失干扰主干表征，使原生稀疏预训练（<code>MSA-PT</code>）与稠密转稀疏继续训练（<code>MSA-CPT</code>）均能平稳收敛。',
      '在 109B-MoE、3T token 的受控消融实验中，原生稀疏预训练在语言建模损失与梯度范数上紧贴稠密 GQA 基线，并在推理、多模态与智能体榜单上全面持平甚至在数学、视频与长距检索上小幅领先。该工作中暴露的硬件瓶颈（GQA 复用率上限、128-token 块粒度过粗及解码期 KV 传输停顿）也直接催生了下一代 <a href="#paper-msa2" data-open="paper:msa2">MSA2</a>。'
    ], isZh);
    mapText(v, '.flow-step', ['步骤 1', '步骤 2', '步骤 3', '步骤 4'], isZh);
    mapText(v, '.flow-name', ['块级打分', 'Top-k + 局部块', 'KV 外层主算子', '梯度截断 KL'], isZh);
    mapText(v, '.flow-desc', [
      '每 GQA 组配 1 个索引查询头与共享索引键，取 128-token 块内最大 logit。',
      '各查询组独立选取 Top-k 块索引，并强制保留当前局部块。',
      '仅在选中 KV 块上做精确 Softmax，通过 KV 外循环算子摊薄 HBM 读取。',
      '两阶段预热 + stop-gradient 将辅助 KL 梯度严格限定在索引投影层。'
    ], isZh);
  }

  function applyPaperRla(isZh) {
    const v = $('#paper-rla');
    if (!v) return;
    setHtml($('.post-tldr p', v), '主流线性注意力变体本质上都退化为“历史状态预测 + 单 token 瞬时校正”，限制了长距联想召回上限。<strong>残差线性注意力（RLA）</strong>及其 Delta Rule 变体（<strong>RDN</strong>）引入显式辅助残差拟合状态、自适应门控与残差截断，在保持严格 <code>O(N)</code> 复杂度的同时显著提升语言建模与召回表现。', isZh);
    mapText(v, '.kpi-lbl', ['时间与显存复杂度', '双循环状态设计', '自适应门控 + 截断'], isZh);
    mapText(v, '.kpi-sub', ['融合分块线性扫描算子', '基础预测 + 残差拟合', 'RDN 稳定长程修正'], isZh);
    setHtml($('.cap', v), '<b>图 1</b> RLA / Residual Delta Net 模块结构：虚线残差拟合通路、Clip 截断模块及 <code>α, β, γ</code> 门控<span class="js-only"> — 点击放大</span>', isZh);
    mapHtml(v, '.post-sec h2', ['预测—校正视角下的表达瓶颈', '辅助残差状态与 Residual Delta Net (RDN)', '核心结论'], isZh);
    mapHtml(v, '.post-sec > p', [
      '线性注意力用定长矩阵状态替代不断增长的 Softmax KV Cache，实现了线性时间训练与常数显存解码。但从预测—校正框架审视，标准门控线性注意力与 Delta Rule 模型每步仅用当前单个 token 的瞬时误差更新状态，导致系统性预测残差跨步累积——这正是线性模型在多查询联想召回任务上仍落后于 Softmax Transformer 的关键原因。',
      '在标准语言建模基准与高难度召回探针上，RLA 与 RDN 均稳定超越对应线性注意力基线及前沿循环模型。将状态压缩视为迭代式残差精修，为不放弃线性扩展性的前提下缩小与全注意力 Transformer 的质量差距提供了清晰机制。'
    ], isZh);
    mapHtml(v, '.note-list li', [
      '<b>显式残差累积（RLA）：</b>在基础循环状态 <code>S<sub>t</sub></code> 之外维护伴随状态 <code>R<sub>t</sub></code>，专门拟合基础预测器残留的历史误差。',
      '<b>自适应门控与残差截断（RDN）：</b>在 Delta Rule 的衰减门 <code>α</code> 与写入门 <code>β</code> 基础上增设专属残差门 <code>γ</code> 与误差截断模块（<code>Clip</code>），抑制离群残差并稳定深层递推。',
      '<b>硬件友好分块执行：</b>双状态共享统一的分块并行扫描形式，直接复用高效线性注意力算子，不引入任何二次复杂度操作。'
    ], isZh);
    const vc = $('.viz-card', v);
    if (vc) {
      setText($('.viz-title', vc), '交互图示 · 循环状态动力学', isZh);
      setText($('.viz-sub', vc), '对比单步瞬时更新与双状态残差校正', isZh);
      mapText(vc, '.viz-seg .viz-btn', ['RLA / RDN（双状态）', '基础线性注意力'], isZh);
    }
  }

  function applyPaperFlexprefill(isZh) {
    const v = $('#paper-flexprefill');
    if (!v) return;
    setHtml($('.post-tldr p', v), '静态稀疏掩码对所有输入提示与注意力头一视同仁，既在简单头上浪费算力，又在动态头上损伤检索精度。<strong>FlexPrefill</strong> 在预填充阶段在线决策每个注意力头的稀疏模式（Vertical-Slash 或 Block-Sparse）与精确计算预算——全程无需任何重新训练。', isZh);
    mapText(v, '.kpi-lbl', ['前 1.77% 口头报告', '在线模式切换', '按头自适应预算', '免训练即插即用'], isZh);
    mapText(v, '.kpi-sub', ['ICLR 2025', 'Vertical-Slash ↔ Block-Sparse', '按累积注意力质量截断', 'Triton · 支持 HF 与 vLLM'], isZh);
    setHtml($('.cap', v), '<b>图 1</b> LLaMA、GLM、Yi 与 Qwen 上的精度—吞吐象限对比：FlexPrefill 全面落于高效率右上象限，领先 FlashAttention、MInference 与 StreamingLLM<span class="js-only"> — 点击放大</span>', isZh);
    mapHtml(v, '.post-sec h2', ['为何离线固定稀疏模式会失效', '两阶段在线自适应机制', '实验结果与工程落地'], isZh);
    mapHtml(v, '.post-sec > p', [
      '在 64K–128K+ 长文本预填充阶段，注意力计算呈二次增长。既往加速方案要么写死固定汇聚+滑窗掩码（StreamingLLM），要么在小型校准集上为每个头离线搜索单一固定模式（MInference）。但真实场景中注意力稀疏度随输入文本与查询深度剧烈变化，死板预算要么在难样本上丢掉关键检索 token，要么在集中型头上白白耗费算力。',
      '基于融合 Triton 算子与一行 <code>patch_model()</code> 集成（兼容 Hugging Face Transformers 与 vLLM），FlexPrefill 在 LLaMA、GLM、Yi、Qwen 多个基座上同时突破速度与精度帕累托前沿，在不修改模型权重的前提下带来显著长文本预填充加速。'
    ], isZh);
    mapHtml(v, '.note-list li', [
      '<b>查询感知稀疏模式判定：</b>利用轻量代表性查询探针，通过 <strong>Jensen–Shannon 散度（JSD）</strong>比较当前头块级注意力分布与预设 Vertical-Slash 近似的差异。满足 <code>JSD &lt; τ</code> 的头保持高速 Vertical-Slash 索引；<code>JSD ≥ τ</code> 的头动态切入查询专属的 Block-Sparse 检索。',
      '<b>累积注意力索引选择：</b>不再为所有头写死固定 top-k，而是对候选块（或竖线/斜线）排序并仅保留累积注意力概率达到阈值 <code>γ</code> 的最小集合（受 <code>min_budget</code> / <code>max_budget</code> 约束）。集中型头极度稀疏，分散型头自动获得更多预算。'
    ], isZh);
    const vc = $('.viz-card', v);
    if (vc) {
      setText($('.viz-title', vc), '交互矩阵 · 动态块稀疏度', isZh);
      setText($('.viz-sub', vc), '切换头模式与 γ 阈值，悬停任意行查看选中块', isZh);
    }
  }

  function applyPaperM2(isZh) {
    const v = $('#paper-m2');
    if (!v) return;
    setHtml($('.post-tldr p', v), '围绕<em>“以极小激活参数释放最大真实世界智能”</em>这一理念，MiniMax-M2 系列将紧凑的 <strong>9.8B 激活 / 229.9B 总参</strong>细粒度 MoE 与可执行工作区数据及 Forge 智能体原生强化学习栈结合，以极低单步推理开销达到前沿软件工程性能。', isZh);
    mapText(v, '.kpi-lbl', ['激活参数量', 'SWE-Bench Pro (M2.7)', '细粒度专家数', '原生上下文窗口'], isZh);
    mapText(v, '.kpi-sub', ['229.9B 总参 · 62 层', '比肩远更大规模模型', 'Sigmoid 门控 · GQA · MTP', '面向多轮智能体循环'], isZh);
    setHtml($('.cap', v), '<b>图 1</b> M2 系列（M2.5 → M2.7）在 SWE-Bench Pro 上与前沿闭源系统的对比<span class="js-only"> — 点击放大</span>', isZh);
    const barCard = $('.bar-card', v);
    if (barCard) setHtml($('.bar-card-title', barCard), '<span>SWE-Bench Pro (%) — ~10B 激活 MoE 对比前沿系统</span><span>越高越好</span>', isZh);
    setHtml($('.post-sec h2', v), '基座架构与协同演进的智能体训练栈', isZh);
    setHtml($('.post-sec > p', v), '长程智能体工作流往往在单次任务中执行数百步工具调用，单 token 解码成本直接决定生产可用性。将激活参数严控在 10B 以内，并重度投入细粒度稀疏路由、可验证轨迹数据与可扩展 RL，使 M2.7 在高吞吐部署条件下实现前沿级代码工程与知识工作能力。', isZh);
    mapText(v, '.flow-step', ['主干架构', '数据基座', 'RL 与自进化'], isZh);
    mapText(v, '.flow-name', ['9.8B 激活 MoE', '可执行工作区', 'Forge 智能体原生 RL'], isZh);
    mapText(v, '.flow-desc', [
      '62 层、256 个细粒度 Sigmoid 门控专家、完整 GQA、192K 上下文与多 token 预测（MTP）。',
      '每条智能体轨迹均扎根真实可执行工具环境，配套产物对齐的可验证奖励信号。',
      '横跨白盒与黑盒智能体脚手架扩展长程 RL；M2.7 可自主调试自身训练与评测框架。'
    ], isZh);
  }

  function applyPaperPma(isZh) {
    const v = $('#paper-pma');
    if (!v) return;
    setHtml($('.post-tldr p', v), '对<strong>恒定学习率</strong>预训练阶段保存的检查点做权重平均远不止事后小技巧：在稠密模型与百亿/千亿 MoE 上，预训练模型合并（PMA）不仅能零额外算力带来大幅性能跃升，还可精准预测完整学习率退火后的最终质量。', isZh);
    mapText(v, '.kpi-lbl', ['验证模型规模', '退火效果预测', '核心工作区间'], isZh);
    mapText(v, '.kpi-sub', ['覆盖稠密与 MoE 基座', '提前预判衰减期最终质量', '抵消高学习率随机噪声'], isZh);
    setHtml($('.cap', v), '<b>图 1</b> 预训练权重空间的 MMLU 等高线：合并后的恒定学习率模型直接落入中央高分盆地（~68.4 MMLU），显著超越各单个检查点<span class="js-only"> — 点击放大</span>', isZh);
    mapHtml(v, '.post-sec h2', ['为何评估预训练中期效果如此昂贵', '核心机理与工程实践指南'], isZh);
    mapHtml(v, '.post-sec > p', [
      '现代 WSD（Warmup–Stable–Decay）预训练调度将大部分算力花在高位恒定学习率平台期，剧烈的随机梯度波动掩盖了检查点退火后的真实潜力。若为每次数据配比或架构消融都单独跑一遍学习率退火分支，将消耗惊人的 GPU 机时。',
      '论文系统消融了合并间隔、检查点数量、加权方案以及稠密/MoE 规模规律，给出了可直接落地的预训练实践配方——把权重合并既用作零 FLOPs 的预训练中期评估代理，也用作平滑训练轨迹的有效手段。'
    ], isZh);
    mapText(v, '.flow-step', ['1. 采样', '2. 合并', '3. 预测'], isZh);
    mapText(v, '.flow-name', ['恒定 LR 轨迹', '预训练权重平均', '零开销退火预报'], isZh);
    mapText(v, '.flow-desc', [
      '在稳定高学习率平台期按间隔采集检查点，此时参数围绕同一损失盆地振荡。',
      '对检查点做线性平均（PMA），抵消随机梯度方差并直接落入盆地中心。',
      '合并后得分即可稳定排序不同实验配置，以极低开销复现完整冷却退火结果。'
    ], isZh);
  }

  function applyPaperFira(isZh) {
    const v = $('#paper-fira');
    if (!v) return;
    setHtml($('.post-tldr p', v), 'LoRA 与 GaLore 等低秩方法通过把更新限制在低秩子空间来节省优化器显存，但也牺牲了全秩表达能力。<strong>Fira</strong> 在保持低秩优化器状态的同时，将自适应优化器的范数缩放系数迁移至正交梯度分量，以低秩显存开销恢复完整的全秩权重更新。', isZh);
    mapText(v, '.kpi-lbl', ['权重与梯度更新', '优化器状态显存', '范数增长限幅器'], isZh);
    mapText(v, '.kpi-sub', ['突破低秩子空间上限', '与 GaLore 持平的显存占用', '抑制突发相对范数尖峰'], isZh);
    setHtml($('.cap', v), '<b>图 1</b> Fira 梯度更新分解：在低秩子空间维护自适应优化器状态（<code>g<sub>sub</sub></code>），并用范数缩放恢复全秩正交补分量（<code>g<sub>outer</sub></code>）<span class="js-only"> — 点击放大</span>', isZh);
    mapHtml(v, '.post-sec h2', ['打破低秩子空间表达瓶颈', '基于范数的梯度缩放与增长限幅'], isZh);
    mapHtml(v, '.post-sec > p', [
      'Adam 等自适应优化器需要在一阶、二阶矩缓存中占用 2 倍模型权重的显存。LoRA 冻结原权重改用低秩旁路，GaLore 将梯度投影进低秩子空间后再更新优化器状态——两者都丢弃了正交梯度分量 <code>(I − PPᵀ)∇W</code>，将优化轨迹束缚在低秩流形内。',
      '在 LLM 预训练与微调多项基准测试中，Fira 作为即插即用替代方案持续超越 LoRA 与 GaLore，在保持低秩显存优势的前提下追平甚至局部超过全秩 Adam。'
    ], isZh);
    mapText(v, '.flow-step', ['分支 1', '分支 2', '稳定器'], isZh);
    mapHtml(v, '.flow-name', ['低秩自适应 (g<sub>sub</sub>)', '正交分量挽救 (g<sub>outer</sub>)', '范数增长限幅器'], isZh);
    mapHtml(v, '.flow-desc', [
      '在投影子空间 <code>P ψ(Pᵀ ∇W)</code> 内运行 Adam，保持优化器一二阶矩紧凑。',
      '利用 Adam 梯度范数缩放跨秩一致的特性，以子空间缩放比 <code>φ</code> 重新缩放正交梯度 <code>(I − PPᵀ)∇W</code>。',
      '平滑梯度范数的突发相对跃升，无需手动重调学习率即可防止训练 loss 尖峰。'
    ], isZh);
  }

  function applyPaperSeed15(isZh) {
    const v = $('#paper-seed15');
    if (!v) return;
    setHtml($('.post-tldr p', v), '<strong>Seed1.5-Thinking</strong> 证明出色的多步推理与通用能力并不需要庞大的稠密激活规模：仅 <strong>20B 激活 / 200B 总参的 MoE</strong> 经大规模强化学习训练即可在 STEM 与编程榜单名列前茅，同时在非推理通用任务上相对 DeepSeek R1 取得 +8% 胜率优势。', isZh);
    mapText(v, '.kpi-lbl', ['激活 / 总参 MoE', 'AIME 2024', 'GPQA Diamond', '非推理任务胜率'], isZh);
    mapText(v, '.kpi-sub', ['紧凑高效推理开销', 'AIME 2025 达 74.0%', 'Codeforces 55.0% · ARC-AGI 39.9%', '对比 DeepSeek R1'], isZh);
    setHtml($('.cap', v), '<b>图 1</b> Seed1.5-Thinking 与 DeepSeek R1、Gemini 2.5 Pro 及 OpenAI o3-mini-high 在多项推理榜单上的对比<span class="js-only"> — 点击放大</span>', isZh);
    const barCard = $('.bar-card', v);
    if (barCard) setHtml($('.bar-card-title', barCard), '<span>Seed1.5-Thinking 核心榜单成绩 (%)</span><span>20B 激活 MoE</span>', isZh);
    setHtml($('.post-sec h2', v), '核心亮点', isZh);
    setHtml($('.post-sec > p', v), '通过大规模强化学习训练长思维链反思，Seed1.5-Thinking 以相对轻量的 20B 激活 MoE 骨架覆盖可验证数学、算法竞赛、STEM 与通用任务。除了在与更大推理模型持平的整体表现和 ARC-AGI 39.9% 的亮眼成绩外，报告还同步发布了更具挑战性的 <strong>BeyondAIME</strong> 与更新版 <strong>Codeforces</strong> 评测集，以应对传统数学竞赛基准逐渐饱和的问题。', isZh);
  }

  function applyProjects(isZh) {
    const idx = $('#projects');
    if (idx) {
      setAttr(idx, 'data-title', '开源项目', isZh);
      setHtml($(':scope > .ln--txt', idx), '<span class="k">总计</span>5 个开源仓库 · 高性能算子、存储模型协同、稀疏注意力与上下文并行', isZh);
      const descs = {
        'msa-kernels': '面向 MiniMax-M3/M4 的生产级 SM100 CUDA / CuTe-DSL 算子库——覆盖变长稀疏注意力、Top-k 索引、稀疏 KL 反向、FP8 分页解码与 M4 高吞吐内核。',
        'mflashkv': '面向稀疏注意力 KV 卸载的 GPU 驱动异步 RDMA–NVMe 存储引擎，原生支持 CUDA SM90+（DOCA GPUNetIO）与昇腾 950（UDMA/URMA），零远端 CPU 开销。',
        'native-sparse-attention-triton': 'Native Sparse Attention (NSA) 的端到端 Triton 开源实现：包含块压缩、压缩注意力 + Top-k 路由、稀疏块注意力及可运行的 ToyNSALlama 模型。',
        'flexprefill-code': 'FlexPrefill 官方 Triton 算子与一行 <code>patch_model()</code> 集成，为 Hugging Face Transformers 与 vLLM 提供免训练动态稀疏预填充加速。',
        'ring-sliding-window-attention': '专为滑动窗口与 StreamingLLM 设计的上下文并行 Ring Attention，具备有界通信轮次并完整支持变长 FlashAttention。'
      };
      $$('.proj-card', idx).forEach((card) => {
        const s = card.dataset.slug;
        if (descs[s]) setHtml($('.proj-desc', card), descs[s], isZh);
      });
    }

    // Project 1: MSA
    const p1 = $('#project-msa-kernels');
    if (p1) {
      setHtml($('.post-tldr p', p1), '驱动 MiniMax-M3（MSA v1）与 MiniMax-M4（MSA v2）的 NVIDIA Blackwell (SM100) 生产级 GPU 算子库。同时提供 Jinja 模板化的 CUDA JIT 算子栈（<code>fmha_sm100</code>）与 CuTe-DSL 稀疏注意力栈，涵盖 BF16 训练、稀疏 KL 反向及 FP8 / FP4 分页解码。', isZh);
      setHtml($('.cap', p1), '<b>图 1</b> 官方仓库架构图——索引分支 Top-k 选块与按组稀疏注意力算子协同<span class="js-only"> — 点击放大</span>', isZh);
      mapText(p1, '.post-sec h2', ['算子栈与公开模块', '快速上手 · MSA v2 训练单步'], isZh);
      const t1 = $('.post-table', p1);
      if (t1) {
        mapText(t1, 'thead th', ['模块 / 算子栈', '适用目标', '核心能力'], isZh);
        mapHtml(t1, 'tbody tr', [
          '<td><code>msa_v2.indexer</code></td><td>M4 训练（<code>nv_dev</code>）</td><td>多头无指数打分、紧凑 4× 压缩 <code>KI</code>、FP16/FP32 分数与 <code>topk_select</code></td>',
          '<td><code>msa_v2.attention</code></td><td>M4 训练 / FP8 预填充</td><td>Shared-KV MQA 稀疏前向与确定性无序 TopK 反向传播</td>',
          '<td><code>msa_v2.kl</code></td><td>索引分支对齐</td><td>消费共享 <code>topk_lse</code> 的融合稀疏 KL 反向（支持 <code>ignore_local_block</code>）</td>',
          '<td><code>fmha_sm100/csrc</code></td><td>SM100 CUDA JIT</td><td>首次导入自动编译的稠密 FMHA 与 <code>sparse_topk_select</code> 索引器</td>',
          '<td><code>fmha_sm100/cute</code></td><td>SM100 CuTe-DSL</td><td>基于 <code>cute.compile</code> 与 HF <code>kernels</code> 的稀疏预填充与分页 FP8 / NVFP4 解码</td>'
        ], isZh);
      }
    }

    // Project 2: MFlashKV
    const p2 = $('#project-mflashkv');
    if (p2) {
      setHtml($('.post-tldr p', p2), '为 MiniMax-M4 池化固态盘 KV 卸载提供动力的开源 GPU 驱动 RDMA–NVMe 存储引擎。以统一 <code>mflashkv::IoBatch</code> 描述符和两阶段 <code>submit_batches</code> / <code>finish_batches</code> 算子同时支持 <strong>CUDA SM90+</strong>（RoCEv2 DOCA GPUNetIO）与 <strong>昇腾 950</strong>（UDMA/URMA），完整支持 CUDA Graph / ACL Graph 重放且零远端存储 CPU 介入。', isZh);
      setHtml($('.cap', p2), '<b>图 1</b> MFlashKV 端到端架构——全局精确 LRU 缓存规划器与 GPU 驱动 <code>submit_batches</code> / <code>finish_batches</code> 引擎直接从池化 SSD 读取 4 KiB 页<span class="js-only"> — 点击放大</span>', isZh);
      mapText(p2, '.post-sec h2', ['核心组件与头文件', '快速上手 · 支持图重放的分离式 SSD 读取（CUDA）'], isZh);
      const t2 = $('.post-table', p2);
      if (t2) {
        mapText(t2, 'thead th', ['组件 / 头文件', '所在层级', '核心职责'], isZh);
        mapHtml(t2, 'tbody tr', [
          '<td><code>include/mflashkv/batch.hpp</code></td><td>跨后端共享描述符</td><td>无 SDK 依赖的 <code>IoBatch</code>、4 KiB <code>IoRequest</code> 与 64 B 对齐 <code>IoStatus</code></td>',
          '<td><code>include/mflashkv/cuda.hpp</code></td><td>CUDA SM90+ (RoCEv2)</td><td>DOCA GPUNetIO <code>IoLink</code>、<code>submit_batches</code> 与 <code>finish_batches</code>（<code>Fused</code> / <code>Pipelined</code>）</td>',
          '<td><code>include/mflashkv/ascend.hpp</code></td><td>昇腾 950 AIV</td><td>基于 CANN + ACLSHMEM UDMA/URMA 的 <code>IoLink</code>，暴露完全一致的分离批处理 API</td>',
          '<td><code>mflashkv_target.ko</code></td><td>NVMe 存储端内核模块</td><td>将原始 NVMe SQ/CQ 与 DMA 暂存区直接暴露给 RDMA，彻底绕过 CPU 逐笔转发</td>'
        ], isZh);
      }
    }

    // Project 3: NSA Triton
    const p3 = $('#project-native-sparse-attention-triton');
    if (p3) {
      setHtml($('.post-tldr p', p3), 'DeepSeek <strong>Native Sparse Attention</strong> 的开源 Triton 实现，完整覆盖变长（<code>cu_seqlens</code>）训练、预填充、KV 缓存解码，并提供即插即用的 <code>NativeSparseAttention</code> PyTorch 模块与可运行 <code>ToyNSALlama</code> 模型。', isZh);
      mapText(p3, '.post-sec h2', ['三分支 Triton 算子流水线', '快速上手 · 变长 NSA 算子'], isZh);
      mapText(p3, '.flow-step', ['分支 1 · 压缩', '分支 2 · 路由', '分支 3 · 精选'], isZh);
      mapText(p3, '.flow-name', ['块级压缩', '压缩注意力 + Top-k', 'Top-k 稀疏注意力'], isZh);
      mapHtml(p3, '.flow-desc', [
        '<code>linear_compress</code>、<code>weightedpool_compress</code> 与 <code>avgpool_compress</code> 对滑窗做折叠压缩并支持位置编码。',
        '<code>compressed_attention</code> 计算粗粒度全局上下文并提取 <code>topk_idx</code>，同时强制保留 <code>init_blocks</code> 与 <code>local_blocks</code>。',
        '<code>topk_sparse_attention</code> 在 Triton 中聚合选中 GQA KV 块，结合 FlashAttention 滑窗与可学习分支门控。'
      ], isZh);
      setHtml($('.post-sec > p', p3), '每个算子均同时提供可读性强的 PyTorch 参考实现（<code>ops.torch</code>）用于单测对拍，以及面向无填充打包批次的融合变长 Triton 算子（<code>ops.triton</code>）。', isZh);
    }

    // Project 4: FlexPrefill
    const p4 = $('#project-flexprefill-code');
    if (p4) {
      setHtml($('.post-tldr p', p4), 'FlexPrefill 官方代码仓库，同时提供独立 <code>flex_prefill_attention</code> Triton 算子与单行 <code>patch_model()</code> 封装，无需重训即可加速 Hugging Face Transformers 和 vLLM 的 4K–128K+ 长文本预填充。', isZh);
      mapText(p4, '.post-sec h2', ['集成层级', '快速上手 · 一行接入 Transformers'], isZh);
      mapText(p4, '.flow-step', ['核心算子', '一行接入', '性能基准'], isZh);
      mapHtml(p4, '.flow-desc', [
        '直接调用的 <code>(q, k, v, gamma, tau)</code> Triton 入口，支持配置 <code>min_budget</code> / <code>max_budget</code>。',
        '单行无侵入替换 Transformers 或 vLLM 中 LLaMA-3.1 与 Qwen2 的注意力层。',
        '端到端 4K–128K 预填充延迟基准脚本，直接对比稠密 FlashAttention 与 FlexPrefill。'
      ], isZh);
    }

    // Project 5: Ring SWA
    const p5 = $('#project-ring-sliding-window-attention');
    if (p5) {
      setHtml($('.post-tldr p', p5), '面向<strong>滑动窗口注意力（SWA）</strong>与 <strong>StreamingLLM</strong>（滑窗 + 注意力汇聚 token）的上下文并行 Ring Attention 实现。利用窗口局部性将环通信轮次严格上界在 <code>C = min(⌈W/M⌉, cp_size − 1)</code>，同时支持定长与 <code>cu_seqlens</code> 变长打包批次。', isZh);
      const vc = $('.viz-card', p5);
      if (vc) {
        setText($('.viz-title', vc), '交互仿真 · Ring CP 通信轮次', isZh);
        setText($('.viz-sub', vc), '4 卡环状 KV 轮转与分布式块注意力掩码同步演进', isZh);
        mapText(vc, '.viz-seg:first-child .viz-btn', ['Ring SWA', 'Ring StreamingLLM'], isZh);
        setText($('button[data-viz-param="-1"]', vc), '自动', isZh);
      }
      setHtml($('.cap', p5), '<b>图 1</b> 连续按 Rank 切分策略与因果滑窗分块掩码上的环状 KV 发送调度<span class="js-only"> — 点击放大</span>', isZh);
      mapText(p5, '.post-sec h2', ['为何滑动窗口极大简化了上下文并行', '快速上手 · 分布式 Ring SWA'], isZh);
      setHtml($('.post-sec > p', p5), '与全因果注意力不同（朴素连续切分会导致严重负载不均），滑动窗口注意力让几乎每个查询都拥有相同的 KV 计算量。将序列连续切分至 <code>cp_size</code> 张卡既天然均衡各卡算力，又只需向前通信 <code>⌈W/M⌉</code> 个前序分片（StreamingLLM 模式下额外同步 Rank 0 的汇聚 token），干净映射到 <code>flash_attn</code> 的 <code>window_size</code> 与 <code>causal</code> 参数。', isZh);
    }
  }

  function applyUtilityViews(isZh) {
    const arch = $('#arch');
    if (arch) {
      setAttr(arch, 'data-title', 'Transformer 架构交互图', isZh);
      setHtml($('.pane-title', arch), 'arch.viz <span class="sub">点击任意 token 固定视角</span>', isZh);
    }

    const out = $('#out');
    if (out) setAttr(out, 'data-title', '输出', isZh);

    const contact = $('#contact');
    if (contact) {
      setAttr(contact, 'data-title', '联系方式', isZh);
      mapHtml(contact, '.ln--txt', [
        '<span class="k">邮箱</span><a href="mailto:laixunhao@pku.edu.cn">laixunhao@pku.edu.cn</a><button class="cp" type="button" data-copy="laixunhao@pku.edu.cn">复制</button>',
        '<span class="k">地点</span>中国 · 北京',
        '<span class="k">链接</span><a href="https://scholar.google.com/citations?user=SEYdIMUAAAAJ&amp;hl=en">Google Scholar</a> · <a href="https://github.com/XunhaoLai">GitHub</a>'
      ], isZh);
    }

    const help = $('#help');
    if (help) {
      setAttr(help, 'data-title', '帮助', isZh);
      const helpMap = {
        'commands': '<span class="k">常用命令</span>',
        'about · whoami': '<span class="kc">about · whoami</span>个人简介与研究方向',
        'pubs · ls publications/': '<span class="kc">pubs · ls publications/</span>查看全部 12 篇论文摘要与筛选',
        'show <slug>': '<span class="kc">show &lt;slug&gt;</span>打开论文技术笔记、原图与交互图示',
        'cat publications/<slug>.md': '<span class="kc">cat publications/&lt;slug&gt;.md</span>同 show（treemsa、mgraph、msa2、mflashkv …）',
        'projects · ls projects/': '<span class="kc">projects · ls projects/</span>开源算子与系统仓库列表',
        'cat projects/<name>': '<span class="kc">cat projects/&lt;name&gt;</span>查看仓库架构与快速上手代码',
        'arch · viz arch.viz': '<span class="kc">arch · viz arch.viz</span>交互式 Transformer 架构动画',
        'contact': '<span class="kc">contact</span>联系方式与主页链接',
        'next · prev': '<span class="kc">next · prev</span>切换上一篇/下一篇论文或项目',
        'filter <year|topic>': '<span class="kc">filter &lt;year|topic&gt;</span>按年份或主题筛选（all、2026、2025、attention、systems、models、training）',
        'theme <dark|light>': '<span class="kc">theme &lt;dark|light&gt;</span>切换深色 / 浅色主题',
        'lang <en|zh>': '<span class="kc">lang &lt;en|zh&gt;</span>切换英文 / 中文界面',
        'random': '<span class="kc">random</span>随机打开一篇论文',
        'clear': '<span class="kc">clear</span>重绘当前视图',
        'shell': '<span class="k">终端指令</span>',
        'ls · cd · pwd': '<span class="kc">ls · cd · pwd</span>像终端一样浏览文件树',
        'grep <term>': '<span class="kc">grep &lt;term&gt;</span>全文检索论文、项目与个人简介',
        'bib <slug>': '<span class="kc">bib &lt;slug&gt;</span>输出指定论文的 BibTeX 引用',
        'tree': '<span class="kc">tree</span>打印站点文件目录树',
        'history · echo · date · uname': '<span class="kc">history · echo · date · uname</span>经典终端小命令',
        'man <cmd>': '<span class="kc">man &lt;cmd&gt;</span>查询指定命令说明',
        'theme toggle': '<span class="kc">theme toggle</span>切换主题（等同按 t 键）',
        'lang toggle': '<span class="kc">lang toggle</span>切换中英文（等同按 l 键）',
        'unknown commands print an error — a few are on purpose.': '未识别的命令会提示错误——其中藏了几个彩蛋。',
        'keys': '<span class="k">快捷键</span>',
        'j / k': '<span class="kc">j / k</span>上下切换文件树（↑ / ↓ 滚动正文）',
        '1 – 4': '<span class="kc">1 – 4</span>快速跳转至四大板块',
        'n / p': '<span class="kc">n / p</span>下一篇 / 上一篇论文或项目',
        '/ or :': '<span class="kc">/ 或 :</span>聚焦底部命令行',
        't': '<span class="kc">t</span>切换深色 / 浅色主题',
        'l': '<span class="kc">l</span>切换英文 / 中文界面',
        'Esc': '<span class="kc">Esc</span>关闭大图预览或移动端侧栏',
        '?': '<span class="kc">?</span>打开本帮助页'
      };
      $$('.ln--txt', help).forEach((ln) => {
        const s = snap(ln);
        if (!('helpKey' in s)) {
          const label = $('.kc, .k', ln);
          s.helpKey = (label ? label.textContent : s.text).trim();
        }
        if (helpMap[s.helpKey]) setHtml(ln, helpMap[s.helpKey], isZh);
      });
    }
  }

  /* ── public language controller ────────────────────────────────────── */

  function currentLang() {
    return root.getAttribute('data-lang') === 'zh' ? 'zh' : 'en';
  }

  function isZh() {
    return currentLang() === 'zh';
  }

  function applyLang(lang, opts) {
    const zh = lang === 'zh';
    const next = zh ? 'zh' : 'en';
    root.setAttribute('data-lang', next);
    root.setAttribute('lang', zh ? 'zh-CN' : 'en');

    applyShell(zh);
    applyAbout(zh);
    applyPubsIndex(zh);
    applyPaperTreemsa(zh);
    applyPaperMgraph(zh);
    applyPaperMsa2(zh);
    applyPaperMflashkv(zh);
    applyPaperM4(zh);
    applyPaperMsa(zh);
    applyPaperRla(zh);
    applyPaperFlexprefill(zh);
    applyPaperM2(zh);
    applyPaperPma(zh);
    applyPaperFira(zh);
    applyPaperSeed15(zh);
    applyProjects(zh);
    applyUtilityViews(zh);

    if (!opts || !opts.silent) {
      document.dispatchEvent(new CustomEvent('xh:lang', { detail: { lang: next } }));
    }
  }

  function setLang(lang) {
    if (lang !== 'en' && lang !== 'zh') return false;
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* storage unavailable */ }
    applyLang(lang);
    return true;
  }

  window.XHI18n = {
    lang: currentLang,
    isZh,
    applyLang,
    setLang,
    toggle: () => setLang(isZh() ? 'en' : 'zh')
  };
})();
