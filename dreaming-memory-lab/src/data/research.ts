/**
 * Offline research dataset for the Dreaming Memory Lab.
 *
 * The copy is deliberately paraphrased and the URLs are stored as references only.
 * The application must never fetch these URLs at runtime.
 */

export type ResearchSourceId = `source_${string}`;
export type ResearchEntryId = `entry_${string}`;
export type ResearchStatementId = `statement_${string}`;
export type ComparisonDimensionId = `dimension_${string}`;

export type ResearchClaimKind =
  | "official_fact"
  | "product_inference"
  | "academic_analogy"
  | "unverified_marketing";

export type ResearchConfidence = "high" | "medium" | "low";

export type ResearchEvidenceLevel =
  | "official_product_release"
  | "official_product_documentation"
  | "official_source_repository"
  | "academic_peer_reviewed"
  | "academic_preprint"
  | "company_commissioned_research";

export type ResearchMaturity =
  | "production_rollout"
  | "research_preview"
  | "alpha_or_beta"
  | "open_source_feature"
  | "developer_framework"
  | "academic_prototype";

export type ComparisonAssessment =
  | "strong"
  | "partial"
  | "absent"
  | "not_disclosed"
  | "not_applicable";

export interface ResearchSource {
  id: ResearchSourceId;
  title: string;
  url: string;
  publisher: string;
  publishedAt?: string;
  accessedAt: "2026-08-02";
  evidenceLevel: ResearchEvidenceLevel;
  note: string;
}

export interface ResearchStatement {
  id: ResearchStatementId;
  kind: ResearchClaimKind;
  confidence: ResearchConfidence;
  text: string;
  sourceIds: readonly ResearchSourceId[];
}

export interface ResearchMechanics {
  trigger: string;
  inputs: string;
  processing: string;
  output: string;
  reviewAndCommit: string;
  temporalAndProvenance: string;
}

export interface ResearchEntry {
  id: ResearchEntryId;
  organization: string;
  product: string;
  category:
    | "dreaming_product"
    | "memory_infrastructure"
    | "ota_agent"
    | "academic_reference";
  maturity: ResearchMaturity;
  terminology: readonly string[];
  summary: string;
  mechanics: ResearchMechanics;
  statements: readonly ResearchStatement[];
  otaImplications: readonly ResearchStatement[];
  boundaryNotes: readonly ResearchStatement[];
  sourceIds: readonly ResearchSourceId[];
}

export interface ComparisonDimension {
  id: ComparisonDimensionId;
  label: string;
  question: string;
  otaImportance: string;
}

export interface ComparisonCell {
  dimensionId: ComparisonDimensionId;
  assessment: ComparisonAssessment;
  summary: string;
  sourceIds: readonly ResearchSourceId[];
}

export interface ComparisonRow {
  entryId: ResearchEntryId;
  cells: readonly ComparisonCell[];
}

export interface ResearchDataset {
  meta: {
    title: string;
    locale: "zh-CN";
    researchedAt: "2026-08-02";
    runtimeFetch: false;
    scope: string;
    coreConclusion: string;
    statementKindGuide: Readonly<Record<ResearchClaimKind, string>>;
  };
  sources: readonly ResearchSource[];
  entries: readonly ResearchEntry[];
  comparisonDimensions: readonly ComparisonDimension[];
  comparisonRows: readonly ComparisonRow[];
  otaDesignImplications: readonly ResearchStatement[];
  boundaryNotes: readonly ResearchStatement[];
}

const ACCESSED_AT = "2026-08-02" as const;

export const researchSources = [
  {
    id: "source_openai_dreaming_2026",
    title: "Dreaming: Better memory for a more helpful ChatGPT",
    url: "https://openai.com/index/chatgpt-memory-dreaming/",
    publisher: "OpenAI",
    publishedAt: "2026-06-04",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_release",
    note: "OpenAI 对 Dreaming V0/V3、后台记忆综合、时间更新与用户可审阅摘要的官方说明。",
  },
  {
    id: "source_openai_memory_controls",
    title: "Memory and new controls for ChatGPT",
    url: "https://openai.com/index/memory-and-new-controls-for-chatgpt/",
    publisher: "OpenAI",
    publishedAt: "2024-02-13",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_release",
    note: "说明 Saved Memories、Chat History、Temporary Chat 以及查看、关闭和删除记忆的控制面。",
  },
  {
    id: "source_anthropic_dreams_docs",
    title: "Dreams — Claude Managed Agents",
    url: "https://platform.claude.com/docs/en/managed-agents/dreams",
    publisher: "Anthropic",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "Claude Dreams research preview 的输入、异步生命周期、复制输出、审阅、采用与丢弃语义。",
  },
  {
    id: "source_anthropic_release_notes_dreams",
    title: "Claude Platform release notes — Dreams research preview",
    url: "https://platform.claude.com/docs/en/release-notes/overview",
    publisher: "Anthropic",
    publishedAt: "2026-05-06",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "记录 Managed Agents Dreams 进入 research preview 及其 beta header。",
  },
  {
    id: "source_letta_sleep_time_paper",
    title: "Sleep-time Compute: Beyond Inference Scaling at Test-time",
    url: "https://arxiv.org/abs/2504.13171",
    publisher: "Letta / UC Berkeley",
    publishedAt: "2025-04-17",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_preprint",
    note: "提出在请求到来前对上下文进行离线计算，并报告数学与软件任务实验。",
  },
  {
    id: "source_letta_sleep_time_repo",
    title: "letta-ai/sleep-time-compute",
    url: "https://github.com/letta-ai/sleep-time-compute",
    publisher: "Letta",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "论文的官方复现实验代码与数据入口。",
  },
  {
    id: "source_letta_code_repo",
    title: "letta-ai/letta-code — memory-first coding agent",
    url: "https://github.com/letta-ai/letta-code",
    publisher: "Letta",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "当前产品仓库把 sleep-time compute 称为 dreaming，并提供周期性 /sleeptime 与 Git 追踪的 MemFS。",
  },
  {
    id: "source_honcho_repo",
    title: "plastic-labs/honcho — memory infrastructure for stateful agents",
    url: "https://github.com/plastic-labs/honcho",
    publisher: "Plastic Labs",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "官方仓库介绍后台 reasoning、peer representation、conclusions、context 与 Dream 配置。",
  },
  {
    id: "source_honcho_changelog",
    title: "Honcho changelog — Agentic Dreamer",
    url: "https://github.com/plastic-labs/honcho/blob/main/CHANGELOG.md",
    publisher: "Plastic Labs",
    publishedAt: "2026-01-19",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "记录 Agentic Dreamer、Deduction/Induction、推理层级与手动触发等版本变化。",
  },
  {
    id: "source_honcho_architecture_map",
    title: "Honcho repository architecture map — Dreamer",
    url: "https://github.com/plastic-labs/honcho/blob/main/CLAUDE.md",
    publisher: "Plastic Labs",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "仓库内维护者说明，描述 scheduled/manual trigger、surprisal 采样、deduction/induction specialists 与 reasoning trees；属于实现说明而非稳定 API 契约。",
  },
  {
    id: "source_openclaw_dreaming_docs",
    title: "Dreaming — OpenClaw",
    url: "https://docs.openclaw.ai/concepts/dreaming",
    publisher: "OpenClaw",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "官方文档描述 Light → REM → Deep 三阶段、阈值晋升、机器状态与 DREAMS.md 审阅面。",
  },
  {
    id: "source_openclaw_memory_docs",
    title: "Memory overview — OpenClaw",
    url: "https://docs.openclaw.ai/concepts/memory",
    publisher: "OpenClaw",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "说明 USER.md、MEMORY.md、daily notes、DREAMS.md 及本地 Markdown 记忆层次。",
  },
  {
    id: "source_graphiti_docs",
    title: "Graphiti overview — temporal context graphs",
    url: "https://help.getzep.com/graphiti/getting-started/overview",
    publisher: "Zep",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "说明 episodic ingestion、bi-temporal edges、fact invalidation、provenance 与 hybrid retrieval。",
  },
  {
    id: "source_graphiti_repo",
    title: "getzep/graphiti — temporal context graphs for AI agents",
    url: "https://github.com/getzep/graphiti",
    publisher: "Zep",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "Graphiti 官方开源仓库，强调事实有效期和由 episode 到事实的 lineage。",
  },
  {
    id: "source_zep_paper",
    title: "Zep: A Temporal Knowledge Graph Architecture for Agent Memory",
    url: "https://arxiv.org/abs/2501.13956",
    publisher: "Zep",
    publishedAt: "2025-01-20",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_preprint",
    note: "Graphiti/Zep 架构与 DMR、LongMemEval 实验；作者均来自产品方，指标不视为独立验证。",
  },
  {
    id: "source_langmem_concepts",
    title: "LangMem core concepts — long-term memory in LLM applications",
    url: "https://langchain-ai.github.io/langmem/concepts/conceptual_guide/",
    publisher: "LangChain",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "区分 semantic/episodic/procedural memory、hot path/background formation 与 memory enrichment。",
  },
  {
    id: "source_langmem_repo",
    title: "langchain-ai/langmem",
    url: "https://github.com/langchain-ai/langmem",
    publisher: "LangChain",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "官方仓库说明 memory manager、background extraction/consolidation 与 LangGraph store 集成。",
  },
  {
    id: "source_mem0_repo_2026",
    title: "mem0ai/mem0 — current memory algorithm",
    url: "https://github.com/mem0ai/mem0",
    publisher: "Mem0",
    publishedAt: "2026-04",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_source_repository",
    note: "仓库声明 2026-04 算法改为 single-pass ADD-only extraction、entity linking、multi-signal 与 temporal retrieval。",
  },
  {
    id: "source_mem0_expiration",
    title: "Memory Expiration in Mem0",
    url: "https://docs.mem0.ai/platform/features/memory-expiration",
    publisher: "Mem0",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_documentation",
    note: "说明 expiration_date 只会让过期记忆停止出现在列表式读取中，不等于物理删除；并区分 expiration、decay 与 delete。",
  },
  {
    id: "source_mem0_paper_2025",
    title: "Mem0: Building Production-Ready AI Agents with Scalable Long-Term Memory",
    url: "https://arxiv.org/abs/2504.19413",
    publisher: "Mem0",
    publishedAt: "2025-04-28",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_preprint",
    note: "描述 2025 时点的动态提取、合并、检索和图记忆；不代表 2026 当前实现。",
  },
  {
    id: "source_booking_trip_planner_2023",
    title: "Booking.com launches new AI Trip Planner",
    url: "https://news.booking.com/bookingcom-launches-new-ai-trip-planner-to-enhance-travel-planning-experience/",
    publisher: "Booking.com",
    publishedAt: "2023-06-27",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_release",
    note: "官方发布稿描述对话规划、需求细化、价格/房源深链和预订衔接；属于公司自述。",
  },
  {
    id: "source_booking_agentic_2025",
    title: "Booking.com debuts customer-facing agentic AI innovations",
    url: "https://news.booking.com/bookingcom-debuts-agentic-ai-innovations-adding-to-its-robust-suite-of-genai-tools-for-customers/",
    publisher: "Booking.com",
    publishedAt: "2025-10-09",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_release",
    note: "官方发布稿描述 Smart Messenger、Auto-Reply、AI Trip Support、人工转接与嵌入式 AI companion。",
  },
  {
    id: "source_expedia_romie_2024",
    title: "Expedia Group introduces Romie",
    url: "https://www.expedia.com/newsroom/spring-product-release-2024/",
    publisher: "Expedia Group",
    publishedAt: "2024-05-14",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_release",
    note: "Romie alpha 的官方发布稿，覆盖群聊、偏好记忆、行程构建、天气/中断监控和替代建议。",
  },
  {
    id: "source_expedia_agent_2025",
    title: "Expedia Group expands B2B platform and launches GenAI partnerships",
    url: "https://ir.expediagroup.com/news-and-events/news/news-details/2025/EXPEDIA-GROUP-EXPANDS-B2B-PLATFORM-AND-LAUNCHES-GENAI-PARTNERSHIPS-TO-ENHANCE-TRAVEL-DISCOVERY/",
    publisher: "Expedia Group",
    publishedAt: "2025-05-14",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "official_product_release",
    note: "官方发布稿描述 Hotels.com AI Agent 使用实时价格、评论和上下文图片，并服务已有订单。",
  },
  {
    id: "source_expedia_trust_gap_2026",
    title: "Expedia Group reveals the AI Trust Gap",
    url: "https://ir.expediagroup.com/news-and-events/news/news-details/2026/Expedia-Group-Reveals-The-AI-Trust-Gap-Travelers-Embrace-AI-for-Planning-but-Rely-on-Trusted-Brands-to-Book/default.aspx",
    publisher: "Expedia Group / YouGov",
    publishedAt: "2026-04-14",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "company_commissioned_research",
    note: "Expedia 委托的跨三国调查；可用于方向性假设，不能当作独立行业定论。",
  },
  {
    id: "source_generative_agents_paper",
    title: "Generative Agents: Interactive Simulacra of Human Behavior",
    url: "https://arxiv.org/abs/2304.03442",
    publisher: "Stanford University / Google Research",
    publishedAt: "2023-04-07",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_preprint",
    note: "提出 memory stream、reflection 和 planning；评价目标是行为可信度而非事实安全。",
  },
  {
    id: "source_sleep_tmr_review_2024",
    title: "An update on recent advances in targeted memory reactivation during sleep",
    url: "https://www.nature.com/articles/s41539-024-00244-8",
    publisher: "npj Science of Learning",
    publishedAt: "2024-04-15",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_peer_reviewed",
    note: "关于睡眠中记忆再激活和巩固的开放获取综述，仅用于生物学类比。",
  },
  {
    id: "source_sleep_methods_review_2024",
    title: "Optimizing the methodology of human sleep and memory research",
    url: "https://www.nature.com/articles/s44159-023-00262-0",
    publisher: "Nature Reviews Psychology",
    publishedAt: "2024-01-12",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_peer_reviewed",
    note: "指出睡眠与记忆巩固研究仍有争议、矛盾结果和方法学边界。",
  },
  {
    id: "source_longmemeval_2024",
    title: "LongMemEval: Benchmarking Chat Assistants on Long-Term Interactive Memory",
    url: "https://arxiv.org/abs/2410.10813",
    publisher: "Salesforce Research / University of Southern California",
    publishedAt: "2024-10-14",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_preprint",
    note: "评估 extraction、multi-session、temporal reasoning、knowledge update 与 abstention 五类能力。",
  },
  {
    id: "source_longmemeval_v2_2026",
    title: "LongMemEval-V2: Evaluating Long-Term Agent Memory Toward Experienced Colleagues",
    url: "https://arxiv.org/abs/2605.12493",
    publisher: "Salesforce Research / University of Southern California",
    publishedAt: "2026-05-12",
    accessedAt: ACCESSED_AT,
    evidenceLevel: "academic_preprint",
    note: "扩展到环境状态、工作流、失败模式和 premise awareness，并报告准确率与延迟权衡。",
  },
] as const satisfies readonly ResearchSource[];

export const researchEntries = [
  {
    id: "entry_openai_dreaming",
    organization: "OpenAI",
    product: "ChatGPT Dreaming V3",
    category: "dreaming_product",
    maturity: "production_rollout",
    terminology: ["saved memories", "chat history", "dreaming", "memory summary"],
    summary: "面向 ChatGPT 消费者产品的后台记忆综合：跨多次对话提炼偏好、项目与约束，并让记忆随时间更新。",
    mechanics: {
      trigger: "后台自动运行；官方未公开完整调度协议。",
      inputs: "Saved Memories 与可引用的 chat history。",
      processing: "跨会话综合记忆状态，优化连续性、相关性和时效性。",
      output: "可供后续对话使用的记忆状态与 memory summary。",
      reviewAndCommit: "用户可查看摘要、补充或更新信息、指示何时提及；也可关闭或删除记忆。",
      temporalAndProvenance: "官方强调会随时间改写时态；未公开面向开发者的 episode-level provenance API。",
    },
    statements: [
      {
        id: "statement_openai_background",
        kind: "official_fact",
        confidence: "high",
        text: "OpenAI 将 Dreaming 描述为引用聊天历史、在后台自动整理记忆的方法；2026 版本称为 Dreaming V3。",
        sourceIds: ["source_openai_dreaming_2026"],
      },
      {
        id: "statement_openai_review",
        kind: "official_fact",
        confidence: "high",
        text: "Dreaming 合成结果可通过记忆摘要页审阅和修改；Temporary Chat 不使用或创建记忆。",
        sourceIds: ["source_openai_dreaming_2026", "source_openai_memory_controls"],
      },
      {
        id: "statement_openai_compute_claim",
        kind: "unverified_marketing",
        confidence: "medium",
        text: "OpenAI 报告其近期改进把向 Free 用户提供 Dreaming 所需计算量约降低 5 倍；公开页面未给出可独立复现实验。",
        sourceIds: ["source_openai_dreaming_2026"],
      },
    ],
    otaImplications: [
      {
        id: "statement_openai_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "OTA 可借鉴“跨行程综合稳定偏好 + 时间衰减”，但酒店库存、票价和营业时间不能被当作持久用户记忆。",
        sourceIds: ["source_openai_dreaming_2026"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_openai_protocol_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "ChatGPT Dreaming 是 OpenAI 的产品架构与命名，不是行业共享协议，也不是公开的 OTA 交易工作流。",
        sourceIds: ["source_openai_dreaming_2026"],
      },
    ],
    sourceIds: ["source_openai_dreaming_2026", "source_openai_memory_controls"],
  },
  {
    id: "entry_anthropic_dreams",
    organization: "Anthropic",
    product: "Claude Managed Agents Dreams",
    category: "dreaming_product",
    maturity: "research_preview",
    terminology: ["dream", "memory store", "sessions", "output store"],
    summary: "以旧 memory store 和 1–100 个历史 sessions 为输入，异步生成独立的新 memory store，原输入不被修改。",
    mechanics: {
      trigger: "开发者通过 beta API 创建异步 dream job。",
      inputs: "一个既有 memory store，加 1–100 个过去 session transcripts。",
      processing: "验证、去重、重组、替换过时或冲突条目，并尝试浮现新洞见。",
      output: "与输入分离的新 memory store；失败或取消时可能保留部分输出。",
      reviewAndCommit: "先在 API/Console 审阅，再选择把输出 store 绑定到未来 session，或删除/归档。",
      temporalAndProvenance: "文档明确保留输入与底层运行 session；未声明输出中的每个新洞见都带可核验事实链。",
    },
    statements: [
      {
        id: "statement_anthropic_copy_on_write",
        kind: "official_fact",
        confidence: "high",
        text: "Claude Dreams 不修改输入 memory store，而是克隆并生成独立输出，使审阅、采用或丢弃成为显式步骤。",
        sourceIds: ["source_anthropic_dreams_docs"],
      },
      {
        id: "statement_anthropic_lifecycle",
        kind: "official_fact",
        confidence: "high",
        text: "Dream job 有 pending、running、completed、failed、canceled 状态；底层 session events 可用于观察处理过程。",
        sourceIds: ["source_anthropic_dreams_docs"],
      },
    ],
    otaImplications: [
      {
        id: "statement_anthropic_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "最适合 OTA Demo 借鉴的是 copy-on-write：Dream 只生成 V4 Draft 与候选记忆，用户接受前 V3 行程和订单都不变化。",
        sourceIds: ["source_anthropic_dreams_docs"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_anthropic_insight_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "“浮现新洞见”不等于验证新事实；OTA 中任何新推断必须保持 hypothesis/candidate 身份，不能直接成为可交易库存。",
        sourceIds: ["source_anthropic_dreams_docs"],
      },
      {
        id: "statement_anthropic_preview_boundary",
        kind: "official_fact",
        confidence: "high",
        text: "Dreams 截至调研日仍是 gated research preview，接口和模型列表可能变化。",
        sourceIds: ["source_anthropic_dreams_docs", "source_anthropic_release_notes_dreams"],
      },
    ],
    sourceIds: ["source_anthropic_dreams_docs", "source_anthropic_release_notes_dreams"],
  },
  {
    id: "entry_letta_sleep_time",
    organization: "Letta",
    product: "Sleep-time Compute / Letta Code Dreaming",
    category: "dreaming_product",
    maturity: "open_source_feature",
    terminology: ["sleep-time compute", "dreaming", "/sleeptime", "MemFS"],
    summary: "把部分推理移到用户请求之外：在空闲期预计算、反思和更新上下文，以减少在线延迟并让长期 Agent 学习。",
    mechanics: {
      trigger: "论文模型在查询前运行；Letta Code 可配置周期性 /sleeptime。",
      inputs: "持久上下文、历史交互和 Agent 的 memory/context repository。",
      processing: "预判后续查询、预计算有用量，或由后台 agent 更新共享 memory blocks。",
      output: "更新后的持久上下文/记忆；Letta Code 的 MemFS 可由 Git 追踪。",
      reviewAndCommit: "开源产品可通过 /palace、/doctor 与 Git 历史检查；并非论文统一规定的人工审批协议。",
      temporalAndProvenance: "Git 追踪有利于版本审计；论文重点是计算分配，不是事实有效期模型。",
    },
    statements: [
      {
        id: "statement_letta_offline_compute",
        kind: "official_fact",
        confidence: "high",
        text: "Sleep-time Compute 论文把计算移到查询之前，通过对既有上下文离线思考来减少测试时计算。",
        sourceIds: ["source_letta_sleep_time_paper", "source_letta_sleep_time_repo"],
      },
      {
        id: "statement_letta_current_naming",
        kind: "official_fact",
        confidence: "high",
        text: "Letta Code 当前仓库把 sleep-time compute 称为 dreaming，并提供周期性 /sleeptime。",
        sourceIds: ["source_letta_code_repo"],
      },
      {
        id: "statement_letta_results",
        kind: "unverified_marketing",
        confidence: "medium",
        text: "论文在改造后的数学任务上报告约 5 倍测试时计算节省及准确率提升；这是特定实验结果，不能外推为 OTA 生产收益。",
        sourceIds: ["source_letta_sleep_time_paper"],
      },
    ],
    otaImplications: [
      {
        id: "statement_letta_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "OTA 可把冲突检测、分支模拟和证据整理放到低优先级后台运行，但“离线算过”不代表动态库存仍然有效，唤醒时必须重新检查。",
        sourceIds: ["source_letta_sleep_time_paper"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_letta_domain_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "Sleep-time Compute 解决的是何时花计算预算；它本身不提供 OTA 的证据锚点、约束校验或交易授权。",
        sourceIds: ["source_letta_sleep_time_paper"],
      },
    ],
    sourceIds: ["source_letta_sleep_time_paper", "source_letta_sleep_time_repo", "source_letta_code_repo"],
  },
  {
    id: "entry_honcho_dreamer",
    organization: "Plastic Labs",
    product: "Honcho Agentic Dreamer",
    category: "dreaming_product",
    maturity: "open_source_feature",
    terminology: ["dreamer", "conclusions", "deduction", "induction", "reasoning tree"],
    summary: "后台推理型记忆基础设施：从消息中维护 peer representations，并在 Dreamer 中用演绎/归纳 specialists 扩展和合并 conclusions。",
    mechanics: {
      trigger: "DreamScheduler 定时触发，或显式 queue task/manual endpoint。",
      inputs: "sessions/messages、现有 conclusions、peer representations。",
      processing: "基于 surprisal 选取候选，经 Deduction 与 Induction specialists 产生新 conclusions、合并冗余并更新 peer cards。",
      output: "显式、演绎和归纳 conclusions，以及可遍历的 reasoning trees。",
      reviewAndCommit: "仓库提供 conclusions/representations/query 面；未发现与 Claude Dreams 等价的稳定 copy-on-write 审批契约。",
      temporalAndProvenance: "reasoning tree 可连接结论与 premises；官方仓库仍在快速演进。",
    },
    statements: [
      {
        id: "statement_honcho_pipeline",
        kind: "official_fact",
        confidence: "medium",
        text: "Honcho 官方仓库描述 Agentic Dreamer 使用演绎与归纳 specialist，对 conclusions 进行扩展、去冗余并更新 peer card。",
        sourceIds: ["source_honcho_changelog", "source_honcho_architecture_map"],
      },
      {
        id: "statement_honcho_reasoning_tree",
        kind: "official_fact",
        confidence: "medium",
        text: "实现说明称 reasoning trees 将结论连接到 premises 与下游结论，可在 recall 时遍历。",
        sourceIds: ["source_honcho_architecture_map"],
      },
      {
        id: "statement_honcho_pareto_claim",
        kind: "unverified_marketing",
        confidence: "low",
        text: "Honcho README 声称其位于 agent memory 的 Pareto frontier；该定位来自厂商，不作为本 Demo 的独立比较结论。",
        sourceIds: ["source_honcho_repo"],
      },
    ],
    otaImplications: [
      {
        id: "statement_honcho_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "Honcho 的 premise→conclusion 树启发 Demo 把“奶奶膝盖不适”到“每日步行需降到 7km 以下”的推理链可视化，但归纳结论仍需用户确认。",
        sourceIds: ["source_honcho_architecture_map"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_honcho_contract_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "本条目部分依据官方代码仓库内的维护者架构说明，不应把当前内部类名视为长期稳定 API。",
        sourceIds: ["source_honcho_architecture_map", "source_honcho_changelog"],
      },
    ],
    sourceIds: ["source_honcho_repo", "source_honcho_changelog", "source_honcho_architecture_map"],
  },
  {
    id: "entry_openclaw_dreaming",
    organization: "OpenClaw",
    product: "memory-core Dreaming",
    category: "dreaming_product",
    maturity: "open_source_feature",
    terminology: ["Light", "REM", "Deep", "Dream Diary", "promotion"],
    summary: "本地文件型记忆的可选后台晋升系统：三阶段整理短期信号，只有 Deep 阶段能把达标候选写入 MEMORY.md。",
    mechanics: {
      trigger: "默认关闭；启用后 memory-core 管理周期性 cron sweep。",
      inputs: "短期 recall state、daily memory files、可用时经过脱敏的 session transcripts。",
      processing: "Light 整理、REM 反思主题、Deep 按分数/召回频次/查询多样性门槛晋升。",
      output: "机器状态写入 memory/.dreams；可读报告写入 DREAMS.md；长期记忆只写 MEMORY.md。",
      reviewAndCommit: "DREAMS.md 提供人工审阅面；Deep promotion 仍会自动写长期记忆。",
      temporalAndProvenance: "daily files 与 staged artifacts 提供本地来源线索；不是完整的双时间事实数据库。",
    },
    statements: [
      {
        id: "statement_openclaw_phases",
        kind: "official_fact",
        confidence: "high",
        text: "OpenClaw Dreaming 依次运行 Light、REM、Deep；只有 Deep 阶段可向 MEMORY.md 做 durable write。",
        sourceIds: ["source_openclaw_dreaming_docs"],
      },
      {
        id: "statement_openclaw_review",
        kind: "official_fact",
        confidence: "high",
        text: "Dreaming 默认关闭，并把人类可读的阶段摘要与 Dream Diary 写到 DREAMS.md。",
        sourceIds: ["source_openclaw_dreaming_docs", "source_openclaw_memory_docs"],
      },
    ],
    otaImplications: [
      {
        id: "statement_openclaw_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "三阶段最适合转译为 Recall/Reconcile/Imagine/Wake 的演示叙事，但 OTA 的硬约束校验必须是独立确定性阶段，不能由“REM 反思”代替。",
        sourceIds: ["source_openclaw_dreaming_docs"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_openclaw_quality_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "阈值与 Dream Diary 提高可解释性，但不保证被晋升内容正确；产品仍需测试误晋升、重复和污染。",
        sourceIds: ["source_openclaw_dreaming_docs"],
      },
    ],
    sourceIds: ["source_openclaw_dreaming_docs", "source_openclaw_memory_docs"],
  },
  {
    id: "entry_graphiti",
    organization: "Zep",
    product: "Graphiti temporal context graph",
    category: "memory_infrastructure",
    maturity: "developer_framework",
    terminology: ["episode", "entity", "fact edge", "valid time", "provenance"],
    summary: "它不是 Dreaming 管线，而是可作为 Dreaming 证据底座的时态知识图：每个事实保留有效期并回指原始 episode。",
    mechanics: {
      trigger: "数据 episode 增量写入时更新图；查询时执行 hybrid retrieval。",
      inputs: "对话、结构化业务数据、JSON、文档等 episodes。",
      processing: "抽取实体与关系，维护有效期，遇到新事实时使旧边失效而非删除。",
      output: "可按当前或历史时间查询的 context graph，以及 episode provenance。",
      reviewAndCommit: "开源框架不自带 Dream proposal 的人工接受流程，需要产品层补充。",
      temporalAndProvenance: "明确区分事实何时有效与系统何时得知，并保留原始 episode lineage。",
    },
    statements: [
      {
        id: "statement_graphiti_temporal",
        kind: "official_fact",
        confidence: "high",
        text: "Graphiti 用带有效期的事实边表示变化；新事实会使旧事实失效，但历史仍保留。",
        sourceIds: ["source_graphiti_docs", "source_graphiti_repo"],
      },
      {
        id: "statement_graphiti_provenance",
        kind: "official_fact",
        confidence: "high",
        text: "实体和事实可追溯到产生它们的原始 episodes，支持来源链与时间查询。",
        sourceIds: ["source_graphiti_docs", "source_graphiti_repo"],
      },
      {
        id: "statement_graphiti_benchmark_claim",
        kind: "unverified_marketing",
        confidence: "low",
        text: "Zep 论文与官网报告了较高 benchmark 准确率和低延迟；由于评测由产品方完成，本 Demo 不据此宣称独立 SOTA。",
        sourceIds: ["source_zep_paper"],
      },
    ],
    otaImplications: [
      {
        id: "statement_graphiti_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "OTA Dreaming 的 claim 应同时保存 validFrom/validTo、recordedAt 与 exact source anchor，过期房价只能留作历史，不能继续参与 feasible 排名。",
        sourceIds: ["source_graphiti_docs", "source_graphiti_repo"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_graphiti_dream_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "Graphiti 解决时间和来源，不负责生成方案、模拟约束或征得用户交易授权。",
        sourceIds: ["source_graphiti_docs"],
      },
    ],
    sourceIds: ["source_graphiti_docs", "source_graphiti_repo", "source_zep_paper"],
  },
  {
    id: "entry_langmem",
    organization: "LangChain",
    product: "LangMem",
    category: "memory_infrastructure",
    maturity: "developer_framework",
    terminology: ["hot path", "background reflection", "memory manager", "enrichment"],
    summary: "面向应用开发者的记忆原语：在对话内或后台抽取、合并和更新 semantic/episodic/procedural memory。",
    mechanics: {
      trigger: "可在对话 hot path 主动管理，也可通过 ReflectionExecutor 在后台/远程运行。",
      inputs: "对话轨迹、当前 memory state、可选的 schema 与 instructions。",
      processing: "LLM 提取、插入、合并、泛化、更新或删除记忆；行为由应用配置。",
      output: "profile 或 collection 形态的 memory records，以及可选 prompt optimization。",
      reviewAndCommit: "框架提供管理原语；copy-on-write、人工确认和审计必须由应用实现。",
      temporalAndProvenance: "支持 metadata/namespace，但官方核心概念没有规定统一的双时间事实模型。",
    },
    statements: [
      {
        id: "statement_langmem_dual_path",
        kind: "official_fact",
        confidence: "high",
        text: "LangMem 明确区分对话内的 active/hot-path formation 与对话后的 background/subconscious reflection。",
        sourceIds: ["source_langmem_concepts", "source_langmem_repo"],
      },
      {
        id: "statement_langmem_app_specific",
        kind: "official_fact",
        confidence: "high",
        text: "LangMem 文档强调好的记忆系统往往依赖具体应用，开发者需决定学什么、何时形成、存在哪里。",
        sourceIds: ["source_langmem_concepts"],
      },
    ],
    otaImplications: [
      {
        id: "statement_langmem_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "OTA 可使用 background manager 抽取偏好候选，但候选状态、同意范围、删除/过期与对排名的隔离要由领域层定义。",
        sourceIds: ["source_langmem_concepts"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_langmem_safety_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "LangMem 是工具箱而非完整安全协议；启用自动 delete/update 不能替代领域审计和用户撤销。",
        sourceIds: ["source_langmem_concepts", "source_langmem_repo"],
      },
    ],
    sourceIds: ["source_langmem_concepts", "source_langmem_repo"],
  },
  {
    id: "entry_mem0",
    organization: "Mem0",
    product: "Mem0",
    category: "memory_infrastructure",
    maturity: "developer_framework",
    terminology: ["memory layer", "ADD-only extraction", "entity linking", "temporal retrieval", "expiration"],
    summary: "通用 Agent 记忆层；当前公开仓库的 2026 算法与 2025 论文存在重要版本差异，必须分开解读。",
    mechanics: {
      trigger: "应用调用 add/search；具体后台调度由集成方式决定。",
      inputs: "用户与 Agent 消息、user/session/agent scope。",
      processing: "当前仓库称为单次 ADD-only 抽取，加 entity linking、多信号检索与时间感知排序。",
      output: "累积 memories 与检索结果。",
      reviewAndCommit: "SDK 提供管理接口，但当前 ADD-only 主算法不以就地更新/删除旧事实为核心。",
      temporalAndProvenance: "当前仓库声称 temporal retrieval；expiration_date 可隐藏过期记录但不删除，旧记录累积意味着应用仍需判断冲突与当前性。",
    },
    statements: [
      {
        id: "statement_mem0_current_algorithm",
        kind: "official_fact",
        confidence: "high",
        text: "Mem0 官方仓库称 2026-04 新算法采用 single-pass ADD-only extraction，不再在该主路径执行 UPDATE/DELETE。",
        sourceIds: ["source_mem0_repo_2026"],
      },
      {
        id: "statement_mem0_version_mismatch",
        kind: "official_fact",
        confidence: "high",
        text: "2025 论文描述动态提取、合并和图记忆，不能直接代表 2026 当前仓库实现。",
        sourceIds: ["source_mem0_repo_2026", "source_mem0_paper_2025"],
      },
      {
        id: "statement_mem0_expiration_semantics",
        kind: "official_fact",
        confidence: "high",
        text: "Mem0 的 expiration 会在日期到期后从 search/get_all 隐藏记忆，但记录仍保留且可按 ID 读取；它与 decay 和 delete 是不同语义。",
        sourceIds: ["source_mem0_expiration"],
      },
      {
        id: "statement_mem0_benchmark_claim",
        kind: "unverified_marketing",
        confidence: "low",
        text: "官方仓库列出的 LoCoMo、LongMemEval、BEAM 成绩来自 Mem0 自己的产品栈；数据集只记录声明，不把它当作跨产品可比结论。",
        sourceIds: ["source_mem0_repo_2026"],
      },
    ],
    otaImplications: [
      {
        id: "statement_mem0_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "若采用 ADD-only 策略，OTA 必须显式保存 supersedes/validity，并在检索后做 current-state reconcile，不能靠覆盖旧记录获得真相。",
        sourceIds: ["source_mem0_repo_2026"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_mem0_pin_version",
        kind: "product_inference",
        confidence: "high",
        text: "任何基于 Mem0 的架构比较都应固定版本和算法；把 2025 论文指标与 2026 产品指标拼接会造成误导。",
        sourceIds: ["source_mem0_repo_2026", "source_mem0_paper_2025"],
      },
    ],
    sourceIds: ["source_mem0_repo_2026", "source_mem0_expiration", "source_mem0_paper_2025"],
  },
  {
    id: "entry_booking_ai_trip_planner",
    organization: "Booking.com",
    product: "AI Trip Planner / embedded AI companion",
    category: "ota_agent",
    maturity: "production_rollout",
    terminology: ["AI Trip Planner", "Smart Messenger", "AI Trip Support", "AI companion"],
    summary: "从独立对话式 Trip Planner 演进到搜索、客服、消息与预订旅程中的嵌入式 AI 能力。",
    mechanics: {
      trigger: "用户对话、搜索、已有订单问题或 partner-to-guest 消息。",
      inputs: "用户需求、Booking.com 房源/价格信息、property 与 reservation context。",
      processing: "生成目的地/住宿/行程建议，回答订单和房源问题，并在复杂情形转人工。",
      output: "推荐列表、价格与深链、客服答案、可继续预订的界面。",
      reviewAndCommit: "用户在 Booking.com 界面选择并完成预订；公开资料未描述后台 Dream memory 审批。",
      temporalAndProvenance: "产品会读取平台房源和订单信息；未公开长期用户记忆的时间/证据数据模型。",
    },
    statements: [
      {
        id: "statement_booking_planner",
        kind: "official_fact",
        confidence: "high",
        text: "Booking.com 2023 官方发布的 AI Trip Planner 支持自然语言细化需求、生成行程并展示平台价格与房源深链。",
        sourceIds: ["source_booking_trip_planner_2023"],
      },
      {
        id: "statement_booking_embedded",
        kind: "official_fact",
        confidence: "high",
        text: "Booking.com 2025 把 AI 能力描述为从独立 Trip Planner 向预订旅程关键节点中的 embedded companion 演进。",
        sourceIds: ["source_booking_agentic_2025"],
      },
      {
        id: "statement_booking_learning_claim",
        kind: "unverified_marketing",
        confidence: "low",
        text: "发布稿称 Smart Messenger 会从历史交互和反馈持续学习；未公开记忆更新算法、独立评测或用户级审阅机制。",
        sourceIds: ["source_booking_agentic_2025"],
      },
    ],
    otaImplications: [
      {
        id: "statement_booking_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "Dreaming Demo 应把建议嵌入真实行程对比与订单上下文，而不是只做聊天；接受建议也只应创建草稿，再由用户明确进入预订。",
        sourceIds: ["source_booking_trip_planner_2023", "source_booking_agentic_2025"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_booking_memory_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "公开资料证明了 OTA 交互与供给衔接，但没有证明 Booking.com 使用名为 Dreaming 的长期记忆系统。",
        sourceIds: ["source_booking_trip_planner_2023", "source_booking_agentic_2025"],
      },
    ],
    sourceIds: ["source_booking_trip_planner_2023", "source_booking_agentic_2025"],
  },
  {
    id: "entry_expedia_romie",
    organization: "Expedia Group",
    product: "Romie / Hotels.com AI Agent",
    category: "ota_agent",
    maturity: "alpha_or_beta",
    terminology: ["Romie", "AI travel buddy", "AI Agent", "dynamic service"],
    summary: "Romie 的愿景覆盖群聊、偏好、行程、天气与中断；后续 Hotels.com AI Agent 强调使用实时价格和订单上下文。",
    mechanics: {
      trigger: "群聊 @Romie、App 搜索/服务入口、行程变化。",
      inputs: "群聊、邮件中的旅行信息、用户偏好、平台实时价格/评论/图片与已有订单。",
      processing: "规划、购物、行程整理、动态中断建议和订单服务。",
      output: "推荐、可购物行程、实时更新和订单变更引导。",
      reviewAndCommit: "用户在 Expedia/Hotels.com 交易面选择；公开资料未披露独立 memory proposal 审批。",
      temporalAndProvenance: "强调实时价格和 disruptions，但没有公开长期记忆 provenance schema。",
    },
    statements: [
      {
        id: "statement_expedia_romie_scope",
        kind: "official_fact",
        confidence: "medium",
        text: "Expedia 2024 发布稿把 Romie alpha 描述为覆盖规划、购物、预订、群聊、邮件导入和行中变化的助手。",
        sourceIds: ["source_expedia_romie_2024"],
      },
      {
        id: "statement_expedia_agent_grounding",
        kind: "official_fact",
        confidence: "high",
        text: "Expedia 2025 发布稿称 Hotels.com AI Agent 会使用实时价格、评论、上下文图片与已有订单。",
        sourceIds: ["source_expedia_agent_2025"],
      },
      {
        id: "statement_expedia_memory_claim",
        kind: "unverified_marketing",
        confidence: "low",
        text: "Romie 被宣传为会逐步记住旅客喜欢的行程、餐饮和酒店类型；没有公开可复现的长期记忆技术细节。",
        sourceIds: ["source_expedia_romie_2024"],
      },
      {
        id: "statement_expedia_trust_claim",
        kind: "unverified_marketing",
        confidence: "medium",
        text: "Expedia 委托的 2026 调查报告称，多数受访者更愿意在可信旅行品牌而非 AI chatbot/agent 处预订；该结果只作为设计方向，不当作全球因果结论。",
        sourceIds: ["source_expedia_trust_gap_2026"],
      },
    ],
    otaImplications: [
      {
        id: "statement_expedia_ota_inference",
        kind: "product_inference",
        confidence: "high",
        text: "Dreaming 可在夜间准备 disruption alternatives 和多人偏好冲突方案，但交易边界应留在可信 OTA 界面，并显示当前价格与支持责任。",
        sourceIds: ["source_expedia_romie_2024", "source_expedia_agent_2025", "source_expedia_trust_gap_2026"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_expedia_status_boundary",
        kind: "product_inference",
        confidence: "high",
        text: "Romie 资料描述的是 2024 alpha 愿景；不能假定其中每项能力在 2026 仍以同一产品形态普遍可用。",
        sourceIds: ["source_expedia_romie_2024"],
      },
    ],
    sourceIds: ["source_expedia_romie_2024", "source_expedia_agent_2025", "source_expedia_trust_gap_2026"],
  },
  {
    id: "entry_generative_agents",
    organization: "Stanford University / Google Research",
    product: "Generative Agents",
    category: "academic_reference",
    maturity: "academic_prototype",
    terminology: ["memory stream", "reflection", "planning"],
    summary: "经典 Agent 反思架构：从完整经验流中综合更高层 reflection，再动态检索以支持计划。",
    mechanics: {
      trigger: "当累计重要度超过阈值时生成 reflection。",
      inputs: "Agent 的自然语言 experience records。",
      processing: "检索近期/重要/相关记忆，生成更高层抽象。",
      output: "可再次进入 memory stream 的 reflections 与计划。",
      reviewAndCommit: "研究原型没有 OTA 交易审批或事实签名。",
      temporalAndProvenance: "reflection 可引用底层记忆，但研究目标不是双时间商业事实治理。",
    },
    statements: [
      {
        id: "statement_generative_agents_reflection",
        kind: "academic_analogy",
        confidence: "high",
        text: "Generative Agents 展示了 observation→reflection→planning 的可行架构模式，且消融实验表明这些模块都影响行为可信度。",
        sourceIds: ["source_generative_agents_paper"],
      },
    ],
    otaImplications: [
      {
        id: "statement_generative_agents_ota",
        kind: "product_inference",
        confidence: "high",
        text: "OTA 可以把多次“安排太紧”的反馈综合为偏好候选，但应展示支持与反证，并要求确认后才进入持久画像。",
        sourceIds: ["source_generative_agents_paper"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_generative_agents_boundary",
        kind: "academic_analogy",
        confidence: "high",
        text: "论文评估的是模拟人物行为的 believability，不是事实正确率、约束满足率或真实交易安全。",
        sourceIds: ["source_generative_agents_paper"],
      },
    ],
    sourceIds: ["source_generative_agents_paper"],
  },
  {
    id: "entry_sleep_consolidation",
    organization: "Academic literature",
    product: "Sleep memory consolidation analogy",
    category: "academic_reference",
    maturity: "academic_prototype",
    terminology: ["reactivation", "consolidation", "integration", "forgetting"],
    summary: "生物学研究支持睡眠期间再激活与巩固的概念，但这只能提供隐喻，不能为软件 Dreaming 的正确性背书。",
    mechanics: {
      trigger: "生物睡眠阶段；TMR 研究会在学习和睡眠中使用关联的感官线索。",
      inputs: "新近编码的记忆痕迹。",
      processing: "再激活、重处理、重分配并与既有记忆网络整合。",
      output: "在后续回忆中表现出的增强、转换或遗忘。",
      reviewAndCommit: "不适用于软件的人类审批语义。",
      temporalAndProvenance: "神经机制不是软件 provenance 模型。",
    },
    statements: [
      {
        id: "statement_sleep_analogy",
        kind: "academic_analogy",
        confidence: "high",
        text: "睡眠研究常用 reactivation、consolidation 和 integration 描述新记忆与既有网络的离线重处理。",
        sourceIds: ["source_sleep_tmr_review_2024"],
      },
      {
        id: "statement_sleep_uncertainty",
        kind: "academic_analogy",
        confidence: "high",
        text: "关于人类睡眠如何影响不同记忆任务，文献仍报告矛盾和不可复现结果；方法学边界需要明确。",
        sourceIds: ["source_sleep_methods_review_2024"],
      },
    ],
    otaImplications: [
      {
        id: "statement_sleep_ota_inference",
        kind: "product_inference",
        confidence: "medium",
        text: "“睡眠/唤醒”适合做产品叙事：后台重放、醒来后报告；安全机制仍必须来自工程校验、审计和人工决定。",
        sourceIds: ["source_sleep_tmr_review_2024", "source_sleep_methods_review_2024"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_sleep_no_equivalence",
        kind: "academic_analogy",
        confidence: "high",
        text: "不要声称 LLM 在真正做梦，或把神经科学机制与模型批处理建立一一对应关系。",
        sourceIds: ["source_sleep_tmr_review_2024", "source_sleep_methods_review_2024"],
      },
    ],
    sourceIds: ["source_sleep_tmr_review_2024", "source_sleep_methods_review_2024"],
  },
  {
    id: "entry_longmemeval",
    organization: "Academic benchmark community",
    product: "LongMemEval / LongMemEval-V2",
    category: "academic_reference",
    maturity: "academic_prototype",
    terminology: ["temporal reasoning", "knowledge update", "abstention", "premise awareness"],
    summary: "为长期记忆建立比“能否想起”更完整的评估框架，包括更新时间、拒答、环境状态与 premise awareness。",
    mechanics: {
      trigger: "离线 benchmark evaluation。",
      inputs: "长跨度多会话历史或环境 trajectories。",
      processing: "检索紧凑证据，再回答带时间、更新、多跳与拒答要求的问题。",
      output: "按能力切片的正确率、证据质量和延迟/调用成本。",
      reviewAndCommit: "不涉及生产记忆写入。",
      temporalAndProvenance: "显式评估 temporal reasoning、knowledge updates、abstention 和 premise awareness。",
    },
    statements: [
      {
        id: "statement_longmemeval_abilities",
        kind: "academic_analogy",
        confidence: "high",
        text: "LongMemEval 覆盖 extraction、multi-session reasoning、temporal reasoning、knowledge update 和 abstention。",
        sourceIds: ["source_longmemeval_2024"],
      },
      {
        id: "statement_longmemeval_v2",
        kind: "academic_analogy",
        confidence: "high",
        text: "LongMemEval-V2 进一步评估动态状态、工作流、环境坑点与 premise awareness，并显示准确率与延迟存在权衡。",
        sourceIds: ["source_longmemeval_v2_2026"],
      },
    ],
    otaImplications: [
      {
        id: "statement_longmemeval_ota",
        kind: "product_inference",
        confidence: "high",
        text: "OTA Dreaming 评估不能只看召回率，还应单测过期价格拒绝、冲突更新、证据回溯、硬约束零违规与新事件隔离。",
        sourceIds: ["source_longmemeval_2024", "source_longmemeval_v2_2026"],
      },
    ],
    boundaryNotes: [
      {
        id: "statement_longmemeval_boundary",
        kind: "academic_analogy",
        confidence: "high",
        text: "Benchmark 成绩依赖数据、模型、检索预算和实现版本，不应横向拼接厂商自报数字。",
        sourceIds: ["source_longmemeval_2024", "source_longmemeval_v2_2026"],
      },
    ],
    sourceIds: ["source_longmemeval_2024", "source_longmemeval_v2_2026"],
  },
] as const satisfies readonly ResearchEntry[];

export const comparisonDimensions = [
  {
    id: "dimension_background_synthesis",
    label: "后台综合",
    question: "是否把跨会话整理、反思或预计算放在主对话之外？",
    otaImportance: "减少在线延迟，并允许在用户离开后发现行程冲突。",
  },
  {
    id: "dimension_copy_on_write",
    label: "草稿隔离",
    question: "Dream 输出是否与当前生效状态隔离，可先审阅再采用？",
    otaImportance: "避免后台流程直接改写已保存行程或订单。",
  },
  {
    id: "dimension_temporal_provenance",
    label: "时间与来源",
    question: "是否同时表达事实有效期、记录时间与可追溯来源？",
    otaImportance: "价格、库存、营业时间和限制都具有强时效性。",
  },
  {
    id: "dimension_human_control",
    label: "人工控制",
    question: "用户或运营者能否查看、接受、丢弃、撤销或删除？",
    otaImportance: "偏好学习与高价值旅行决策需要透明和可逆。",
  },
  {
    id: "dimension_hypothesis_separation",
    label: "推断隔离",
    question: "新洞见/反思是否与已验证事实保持不同状态？",
    otaImportance: "“可能偏好少走路”不能冒充已确认硬约束。",
  },
  {
    id: "dimension_dynamic_ota_grounding",
    label: "动态供给落地",
    question: "公开资料是否说明接入实时价格、订单或营业状态？",
    otaImportance: "只有接入当前供给，方案才可能进入可预订流程。",
  },
  {
    id: "dimension_transaction_boundary",
    label: "交易边界",
    question: "系统是否把建议/草稿与最终预订或外部动作分开？",
    otaImportance: "Dreaming 不应在无人确认时下单、取消或付款。",
  },
] as const satisfies readonly ComparisonDimension[];

export const comparisonRows = [
  {
    entryId: "entry_openai_dreaming",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "strong", summary: "官方明确为后台跨聊天综合。", sourceIds: ["source_openai_dreaming_2026"] },
      { dimensionId: "dimension_copy_on_write", assessment: "partial", summary: "有可审阅摘要，但未公开开发者级输出 store/版本 CAS。", sourceIds: ["source_openai_dreaming_2026"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "强调随时间更新，未公开 episode-level lineage。", sourceIds: ["source_openai_dreaming_2026"] },
      { dimensionId: "dimension_human_control", assessment: "strong", summary: "支持查看、修改、关闭、删除和 Temporary Chat。", sourceIds: ["source_openai_memory_controls"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "not_disclosed", summary: "公开说明未给出候选/事实状态机。", sourceIds: ["source_openai_dreaming_2026"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "消费者通用记忆，不是 OTA 供给系统。", sourceIds: ["source_openai_dreaming_2026"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "not_disclosed", summary: "页面未定义交易批准协议。", sourceIds: ["source_openai_dreaming_2026"] },
    ],
  },
  {
    entryId: "entry_anthropic_dreams",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "strong", summary: "异步 job，耗时可达分钟到小时。", sourceIds: ["source_anthropic_dreams_docs"] },
      { dimensionId: "dimension_copy_on_write", assessment: "strong", summary: "输入不变，输出是独立 memory store。", sourceIds: ["source_anthropic_dreams_docs"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "保留输入 sessions 和运行事件，但未承诺逐结论时间证据。", sourceIds: ["source_anthropic_dreams_docs"] },
      { dimensionId: "dimension_human_control", assessment: "strong", summary: "可审阅、采用、删除/归档、取消。", sourceIds: ["source_anthropic_dreams_docs"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "partial", summary: "新 insights 进入独立 store，但其内部状态分类未公开。", sourceIds: ["source_anthropic_dreams_docs"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "通用 Managed Agents memory，不含 OTA 供给契约。", sourceIds: ["source_anthropic_dreams_docs"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "partial", summary: "采用 store 是显式动作，但外部交易仍由应用负责。", sourceIds: ["source_anthropic_dreams_docs"] },
    ],
  },
  {
    entryId: "entry_letta_sleep_time",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "strong", summary: "核心就是把计算移到请求前/空闲期。", sourceIds: ["source_letta_sleep_time_paper", "source_letta_code_repo"] },
      { dimensionId: "dimension_copy_on_write", assessment: "partial", summary: "MemFS/Git 可版本化，但论文没有统一草稿采用协议。", sourceIds: ["source_letta_code_repo"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "Git 有变更历史，缺少业务事实有效期规范。", sourceIds: ["source_letta_code_repo"] },
      { dimensionId: "dimension_human_control", assessment: "partial", summary: "可查看/诊断记忆，具体批准规则由产品配置。", sourceIds: ["source_letta_code_repo"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "not_disclosed", summary: "没有通用 claim/hypothesis 类型契约。", sourceIds: ["source_letta_sleep_time_paper"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "研究和 coding agent 不接 OTA 实时供给。", sourceIds: ["source_letta_sleep_time_paper"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "not_disclosed", summary: "需要应用自行定义。", sourceIds: ["source_letta_code_repo"] },
    ],
  },
  {
    entryId: "entry_honcho_dreamer",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "strong", summary: "后台 queue 与 scheduled/manual dream。", sourceIds: ["source_honcho_architecture_map"] },
      { dimensionId: "dimension_copy_on_write", assessment: "not_disclosed", summary: "未发现稳定的独立输出 store 采用协议。", sourceIds: ["source_honcho_repo"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "reasoning tree 连接 premises，但非完整双时间模型。", sourceIds: ["source_honcho_architecture_map"] },
      { dimensionId: "dimension_human_control", assessment: "partial", summary: "Conclusions 可查询管理，人工审批流程需应用补充。", sourceIds: ["source_honcho_repo"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "strong", summary: "实现区分 explicit、deductive、inductive conclusions。", sourceIds: ["source_honcho_architecture_map"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "通用 peer memory，不是 OTA inventory。", sourceIds: ["source_honcho_repo"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "not_disclosed", summary: "需要宿主应用定义。", sourceIds: ["source_honcho_repo"] },
    ],
  },
  {
    entryId: "entry_openclaw_dreaming",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "strong", summary: "启用后由 cron 执行 sweep。", sourceIds: ["source_openclaw_dreaming_docs"] },
      { dimensionId: "dimension_copy_on_write", assessment: "partial", summary: "阶段产物分层，但 Deep 会直接晋升到 MEMORY.md。", sourceIds: ["source_openclaw_dreaming_docs"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "daily files/机器状态可追踪，非双时间图。", sourceIds: ["source_openclaw_memory_docs"] },
      { dimensionId: "dimension_human_control", assessment: "strong", summary: "默认关闭且有 DREAMS.md 人工审阅面。", sourceIds: ["source_openclaw_dreaming_docs"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "partial", summary: "短期候选与 durable memory 分层，但晋升后类型弱化。", sourceIds: ["source_openclaw_dreaming_docs"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "本地 Agent memory，不含 OTA supply。", sourceIds: ["source_openclaw_memory_docs"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "not_disclosed", summary: "未定义外部预订动作。", sourceIds: ["source_openclaw_dreaming_docs"] },
    ],
  },
  {
    entryId: "entry_graphiti",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "partial", summary: "增量图构建与查询，不是完整 Dream job。", sourceIds: ["source_graphiti_docs"] },
      { dimensionId: "dimension_copy_on_write", assessment: "absent", summary: "事实增量更新图；proposal 隔离需上层实现。", sourceIds: ["source_graphiti_docs"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "strong", summary: "有效期、获知时间、episode lineage 是核心。", sourceIds: ["source_graphiti_docs", "source_graphiti_repo"] },
      { dimensionId: "dimension_human_control", assessment: "partial", summary: "框架可检查图，但无内置 Dream 接受流程。", sourceIds: ["source_graphiti_repo"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "partial", summary: "事实与 episode 明确；hypothesis workflow 需应用实现。", sourceIds: ["source_graphiti_repo"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "partial", summary: "可摄取结构化业务数据，但没有开箱即用 OTA adapter。", sourceIds: ["source_graphiti_docs"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "absent", summary: "不是交易系统。", sourceIds: ["source_graphiti_docs"] },
    ],
  },
  {
    entryId: "entry_langmem",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "strong", summary: "官方提供 background reflection pattern。", sourceIds: ["source_langmem_concepts", "source_langmem_repo"] },
      { dimensionId: "dimension_copy_on_write", assessment: "absent", summary: "默认 manager 可直接 upsert/delete；草稿需自建。", sourceIds: ["source_langmem_concepts"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "支持 metadata/namespace，无统一双时间契约。", sourceIds: ["source_langmem_concepts"] },
      { dimensionId: "dimension_human_control", assessment: "partial", summary: "操作权限可配置，审阅 UI 需产品实现。", sourceIds: ["source_langmem_repo"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "partial", summary: "可用 schema 建模，框架不强制。", sourceIds: ["source_langmem_concepts"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "通用 memory utilities。", sourceIds: ["source_langmem_repo"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "absent", summary: "由应用定义。", sourceIds: ["source_langmem_repo"] },
    ],
  },
  {
    entryId: "entry_mem0",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "partial", summary: "记忆添加可异步集成，但当前主张聚焦 single-pass ADD。", sourceIds: ["source_mem0_repo_2026"] },
      { dimensionId: "dimension_copy_on_write", assessment: "absent", summary: "不是独立 Dream output store 模型。", sourceIds: ["source_mem0_repo_2026"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "提供 temporal retrieval 与可逆 expiration；逐条来源闭包仍由应用验证。", sourceIds: ["source_mem0_repo_2026", "source_mem0_expiration"] },
      { dimensionId: "dimension_human_control", assessment: "partial", summary: "API/SDK 可管理 memories，但无统一确认状态机。", sourceIds: ["source_mem0_repo_2026"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "not_disclosed", summary: "当前公开主算法没有 claim/hypothesis 分层。", sourceIds: ["source_mem0_repo_2026"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "absent", summary: "通用 memory layer。", sourceIds: ["source_mem0_repo_2026"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "absent", summary: "由应用实现。", sourceIds: ["source_mem0_repo_2026"] },
    ],
  },
  {
    entryId: "entry_booking_ai_trip_planner",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "not_disclosed", summary: "公开资料未披露后台跨会话综合架构。", sourceIds: ["source_booking_agentic_2025"] },
      { dimensionId: "dimension_copy_on_write", assessment: "partial", summary: "推荐到用户选择再预订，但无 Dream store 模型。", sourceIds: ["source_booking_trip_planner_2023"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "会读房源/订单上下文，长期记忆时态模型未披露。", sourceIds: ["source_booking_agentic_2025"] },
      { dimensionId: "dimension_human_control", assessment: "strong", summary: "用户在界面细化、选择并完成预订；复杂客服可转人工。", sourceIds: ["source_booking_trip_planner_2023", "source_booking_agentic_2025"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "not_disclosed", summary: "未公开。", sourceIds: ["source_booking_agentic_2025"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "strong", summary: "平台价格、房源、property 与 reservation context。", sourceIds: ["source_booking_trip_planner_2023", "source_booking_agentic_2025"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "strong", summary: "建议/深链与用户完成预订是不同步骤。", sourceIds: ["source_booking_trip_planner_2023"] },
    ],
  },
  {
    entryId: "entry_expedia_romie",
    cells: [
      { dimensionId: "dimension_background_synthesis", assessment: "partial", summary: "宣传偏好学习和 disruption monitoring，内部机制未披露。", sourceIds: ["source_expedia_romie_2024"] },
      { dimensionId: "dimension_copy_on_write", assessment: "partial", summary: "推荐/行程与交易界面分开，无公开 Dream store。", sourceIds: ["source_expedia_romie_2024"] },
      { dimensionId: "dimension_temporal_provenance", assessment: "partial", summary: "使用实时价格与订单，长期记忆 provenance 未披露。", sourceIds: ["source_expedia_agent_2025"] },
      { dimensionId: "dimension_human_control", assessment: "strong", summary: "群聊可按需 @，交易仍在 Expedia/Hotels.com。", sourceIds: ["source_expedia_romie_2024", "source_expedia_agent_2025"] },
      { dimensionId: "dimension_hypothesis_separation", assessment: "not_disclosed", summary: "未公开偏好候选状态。", sourceIds: ["source_expedia_romie_2024"] },
      { dimensionId: "dimension_dynamic_ota_grounding", assessment: "strong", summary: "实时价格、评论、图片、天气/中断与订单上下文。", sourceIds: ["source_expedia_romie_2024", "source_expedia_agent_2025"] },
      { dimensionId: "dimension_transaction_boundary", assessment: "strong", summary: "规划入口与可信 OTA 预订/服务面衔接。", sourceIds: ["source_expedia_agent_2025", "source_expedia_trust_gap_2026"] },
    ],
  },
] as const satisfies readonly ComparisonRow[];

export const otaDesignImplications = [
  {
    id: "statement_ota_implication_copy_on_write",
    kind: "product_inference",
    confidence: "high",
    text: "Dream 输出必须是独立 Proposal/V4 Draft：后台运行不能修改当前行程、订单、支付或外部系统。",
    sourceIds: ["source_anthropic_dreams_docs", "source_expedia_trust_gap_2026"],
  },
  {
    id: "statement_ota_implication_evidence_graph",
    kind: "product_inference",
    confidence: "high",
    text: "采用 episode→anchor→claim→conflict→hypothesis→scenario 的证据图；每个推断都回指具体来源，不允许无来源的“梦境事实”。",
    sourceIds: ["source_graphiti_docs", "source_honcho_architecture_map"],
  },
  {
    id: "statement_ota_implication_temporal_gate",
    kind: "product_inference",
    confidence: "high",
    text: "价格、库存、营业时间和交通状态在 Simulate 与 Accept 两个时点都要校验；过期 premise 只能产生 needs_refresh，不能标为 feasible。",
    sourceIds: ["source_graphiti_docs", "source_openai_dreaming_2026", "source_longmemeval_2024"],
  },
  {
    id: "statement_ota_implication_memory_candidate",
    kind: "product_inference",
    confidence: "high",
    text: "跨行程总结出的“家庭/长辈出游更偏好少走路和留白”先作为 MemoryProposal；确认前不得影响排序。",
    sourceIds: ["source_generative_agents_paper", "source_langmem_concepts", "source_openai_memory_controls"],
  },
  {
    id: "statement_ota_implication_deterministic_constraints",
    kind: "product_inference",
    confidence: "high",
    text: "LLM 可辅助抽取、假设和叙事；房间容量、总价、步行距离、楼梯和营业时间必须由确定性约束引擎验证。",
    sourceIds: ["source_anthropic_dreams_docs", "source_longmemeval_v2_2026"],
  },
  {
    id: "statement_ota_implication_wake_report",
    kind: "product_inference",
    confidence: "high",
    text: "Wake Report 应同时展示发现了什么、为何相信、哪里仍未知、两个可选方案、候选记忆和任何新事件/过期警告。",
    sourceIds: ["source_openclaw_dreaming_docs", "source_anthropic_dreams_docs", "source_graphiti_repo"],
  },
  {
    id: "statement_ota_implication_evaluation",
    kind: "product_inference",
    confidence: "high",
    text: "评估维度至少包含 temporal correctness、knowledge update、abstention、premise awareness、hard-constraint violations、undo 与 audit integrity。",
    sourceIds: ["source_longmemeval_2024", "source_longmemeval_v2_2026"],
  },
] as const satisfies readonly ResearchStatement[];

export const researchBoundaryNotes = [
  {
    id: "statement_boundary_no_shared_protocol",
    kind: "product_inference",
    confidence: "high",
    text: "Dreaming 不是行业共享协议：OpenAI 指后台记忆综合，Anthropic 指复制式 memory-store rebuild，Letta 指空闲期计算，OpenClaw 指分阶段晋升，Honcho 指演绎/归纳 consolidation。",
    sourceIds: [
      "source_openai_dreaming_2026",
      "source_anthropic_dreams_docs",
      "source_letta_sleep_time_paper",
      "source_openclaw_dreaming_docs",
      "source_honcho_architecture_map",
    ],
  },
  {
    id: "statement_boundary_marketing",
    kind: "unverified_marketing",
    confidence: "high",
    text: "厂商自报的 SOTA、准确率、满意度、算力节省和消费者意愿只记录为声明；除非同一任务、模型、数据与预算可复现，不做排名。",
    sourceIds: ["source_zep_paper", "source_mem0_repo_2026", "source_expedia_trust_gap_2026", "source_booking_agentic_2025"],
  },
  {
    id: "statement_boundary_biology",
    kind: "academic_analogy",
    confidence: "high",
    text: "人类睡眠中的再激活/巩固是命名和交互隐喻，不证明软件系统具有意识、REM 等价物或天然正确性。",
    sourceIds: ["source_sleep_tmr_review_2024", "source_sleep_methods_review_2024"],
  },
  {
    id: "statement_boundary_inference_not_fact",
    kind: "product_inference",
    confidence: "high",
    text: "Reflection、induction、new insight 与 personalized guess 都不是已验证事实；必须携带来源、置信带、支持/反证和 review status。",
    sourceIds: ["source_honcho_architecture_map", "source_generative_agents_paper", "source_anthropic_dreams_docs"],
  },
  {
    id: "statement_boundary_memory_not_inventory",
    kind: "product_inference",
    confidence: "high",
    text: "用户偏好可以长期化，OTA 动态供给不可以；任何缓存的库存、价格、营业时间和政策都必须带 expiresAt 并在使用时刷新。",
    sourceIds: ["source_graphiti_docs", "source_openai_dreaming_2026", "source_expedia_agent_2025"],
  },
  {
    id: "statement_boundary_planning_not_booking",
    kind: "product_inference",
    confidence: "high",
    text: "Dreaming 的授权范围是分析和生成可审阅草稿，不包含自主预订、付款、取消、改签或向第三方发送消息。",
    sourceIds: ["source_anthropic_dreams_docs", "source_booking_trip_planner_2023", "source_expedia_trust_gap_2026"],
  },
  {
    id: "statement_boundary_versioning",
    kind: "product_inference",
    confidence: "high",
    text: "快速演进产品必须标注访问日期与版本；Mem0 2025 论文和 2026 ADD-only 实现的差异是典型例子。",
    sourceIds: ["source_mem0_repo_2026", "source_mem0_paper_2025"],
  },
] as const satisfies readonly ResearchStatement[];

export const researchDataset = {
  meta: {
    title: "OTA Travel Agent Dreaming：行业研究与设计证据集",
    locale: "zh-CN",
    researchedAt: "2026-08-02",
    runtimeFetch: false,
    scope: "面向 AI 产品经理与技术研发团队，聚焦后台记忆综合、证据/时间治理、人工审阅和 OTA 交易边界。",
    coreConclusion: "LLM 可以帮助 Agent 做梦，但证据、时间、约束和人的决定负责让它安全地醒来。",
    statementKindGuide: {
      official_fact: "可由产品方官方文档、发布稿或官方代码仓库直接支持的事实；不自动代表独立验证的效果。",
      product_inference: "本项目基于来源得出的 OTA 设计判断，不是来源方原话或行业标准。",
      academic_analogy: "来自论文的架构启发或生物学类比，不能直接当作生产产品能力。",
      unverified_marketing: "厂商自报的效果、定位、调查或性能；保留来源但不据此做独立结论。",
    },
  },
  sources: researchSources,
  entries: researchEntries,
  comparisonDimensions,
  comparisonRows,
  otaDesignImplications,
  boundaryNotes: researchBoundaryNotes,
} as const satisfies ResearchDataset;
