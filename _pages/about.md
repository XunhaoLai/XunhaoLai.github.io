---
permalink: /
title: "About me"
author_profile: true
redirect_from: 
  - /about/
  - /about.html
---

Hi👋! My name is Xunhao Lai (赖勋豪). I am a Master’s student at the [School of Intelligence Science and Technology](https://sai.pku.edu.cn/znxyenglish/) at [Peking University](https://english.pku.edu.cn). Before that, I was an undergraduate student at [Yuan Pei College, Peking University](https://yuanpei.pku.edu.cn/en/).

My research focuses on natural language processing and large language models. Specifically, I concentrate on long context models, exploring innovative and efficient attention mechanisms, as well as optimizing the efficiency of model training and inference.

## Publications

### [ICLR 2025 Oral] FlexPrefill: A Context-Aware Sparse Attention Mechanism for Efficient Long-Sequence Inference

**Xunhao Lai**, Jianqiao Lu, Yao Luo, Yiyuan Ma, Xun Zhou

[![arxiv](https://img.shields.io/badge/arXiv-2502.20766-b31b1b.svg?style=flat-square)](https://arxiv.org/abs/2502.20766)
[![GitHub](https://img.shields.io/badge/-GitHub-black?logo=github&style=flat-square)](https://github.com/bytedance/FlexPrefill)

<div style="margin-bottom: 20px; overflow: hidden;">
<img src="/images/about_flexprefill.jpg" alt="FlexPrefill" style="float: left; width: 33%; margin-right: 10px;">
<p>FlexPrefill is a flexible sparse pre-filling mechanism for LLMs that dynamically adjusts attention patterns in real-time, improving speed and accuracy in long-sequence inference.</p>
</div>

### Fira: Can We Achieve Full-rank Training of LLMs Under Low-rank Constraint?

Xi Chen, Kaituo Feng, Changsheng Li, **Xunhao Lai**, Xiangyu Yue, Ye Yuan, Guoren Wang

[![arxiv](https://img.shields.io/badge/arXiv-2410.01623-b31b1b.svg?style=flat-square)](https://arxiv.org/abs/2410.01623)
[![GitHub](https://img.shields.io/badge/-GitHub-black?logo=github&style=flat-square)](https://github.com/xichen-fy/Fira)

<div style="margin-bottom: 20px; overflow: hidden;">
<img src="/images/about_fira.jpg" alt="Fira" style="float: left; width: 33%; margin-right: 10px;">
<p>Fira is a new training framework for LLMs that achieves full-rank training performance while maintaining low-rank memory efficiency in both pre-training and fine-tuning.</p>
</div>

### Model Merging in Pre-training of Large Language Models

Yunshui Li, Yiyuan Ma, Shen Yan, Chaoyi Zhang, Jing Liu, Jianqiao Lu, Ziwen Xu, Mengzhao Chen, Minrui Wang, Shiyi Zhan, Jin Ma, **Xunhao Lai**, Deyi Liu, Yao Luo, Xingyan Bin, Hongbin Ren, Mingji Han, Wenhao Hao, Bairen Yi, LingJun Liu, Bole Ma, Xiaoying Jia, Xun Zhou, Siyuan Qiao, Liang Xiang, Yonghui Wu

[![arxiv](https://img.shields.io/badge/arXiv-2505.12082-b31b1b.svg?style=flat-square)](https://arxiv.org/abs/2505.12082)

<div style="margin-bottom: 20px; overflow: hidden;">
<img src="/images/about_pma.png" alt="PMA" style="float: left; width: 33%; margin-right: 10px;">
<p>This paper comprehensively investigates model merging in pre-training, showing that merging constant-learning-rate checkpoints improves performance and provides ablation-driven insights.</p>
</div>

### The MiniMax-M2 Series: Mini Activations Unleashing Max Real-World Intelligence

MiniMax Team, **Xunhao Lai**, et al.

[![arxiv](https://img.shields.io/badge/arXiv-2605.26494-b31b1b.svg?style=flat-square)](https://arxiv.org/abs/2605.26494)
[![Hugging Face](https://img.shields.io/badge/-Hugging%20Face-fbbf24?logo=huggingface&logoColor=black&style=flat-square)](https://huggingface.co/MiniMaxAI/MiniMax-M2.7)

<div style="margin-bottom: 20px; overflow: hidden;">
<img src="/images/about_m2.png" alt="M2" style="float: left; width: 33%; margin-right: 10px;">
<p>The MiniMax-M2 series is a Mixture-of-Experts LLM family for agentic deployment, combining agent-driven data and scalable RL to deliver strong real-world intelligence with only 9.8B activated parameters per token.</p>
</div>

### MiniMax Sparse Attention

**Xunhao Lai**, Weiqi Xu, Yufeng Yang, Qiaorui Chen, Yang Xu, Lunbin Zeng, Xiaolong Li, Haohai Sun, Haichao Zhu, Vito Zhang, Jinkai Hu, Jiayao Li, Rui Gao, Zekun Li, Songquan Zhu, Jingkai Zhou, Pengyu Zhao

[![arxiv](https://img.shields.io/badge/arXiv-2606.13392-b31b1b.svg?style=flat-square)](https://arxiv.org/abs/2606.13392)
[![GitHub](https://img.shields.io/badge/-GitHub-black?logo=github&style=flat-square)](https://github.com/MiniMax-AI/MSA)
[![Hugging Face](https://img.shields.io/badge/-Hugging%20Face-fbbf24?logo=huggingface&logoColor=black&style=flat-square)](https://huggingface.co/MiniMaxAI/MiniMax-M3)

<div style="margin-bottom: 20px; overflow: hidden;">
<img src="/images/about_msa.png" alt="MSA" style="float: left; width: 33%; margin-right: 10px;">
<p>MSA powers MiniMax M3, a native multimodal ~428B-parameter model with 1M context. Built on GQA, it substantially reduces long-context attention cost while preserving model quality, delivering practical million-token inference speedups in both prefilling and decoding.</p>
</div>

## Open-Source Projects

### native-sparse-attention-triton

[![GitHub](https://img.shields.io/badge/-GitHub-black?logo=github&style=flat-square)](https://github.com/XunhaoLai/native-sparse-attention-triton)

Implemented the Deepseek Native Sparse Attention kernel using Triton, providing flexible and efficient sparse attention training code.

### FlexPrefill

[![GitHub](https://img.shields.io/badge/-GitHub-black?logo=github&style=flat-square)](https://github.com/bytedance/FlexPrefill)

Implemented the FlexPrefill long-text inference acceleration algorithm, offering a flexible and efficient acceleration solution for long context LLMs.

### ring-sliding-window-attention

[![GitHub](https://img.shields.io/badge/-GitHub-black?logo=github&style=flat-square)](https://github.com/XunhaoLai/ring-sliding-window-attention)

Implemented the Ring Attention algorithm for Sliding Window Attention, enabling context-parallel training for long sequences.

## Contact

E-mail: <laixunhao@pku.edu.cn>

<!-- WeChat: lailailaixunhao -->

Address: Peking University, Beijing, China
