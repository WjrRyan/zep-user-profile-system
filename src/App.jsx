import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Bot,
  Brain,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clock3,
  Copy,
  Database,
  FileText,
  Filter,
  GitBranch,
  Globe2,
  Layers3,
  LockKeyhole,
  MessageSquareText,
  MoreHorizontal,
  Network,
  Plus,
  RefreshCw,
  Search,
  ServerCog,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  UsersRound,
  Zap,
} from 'lucide-react';

const tabs = [
  { id: 'profile', label: '基础档案', icon: UserRound },
  { id: 'graph', label: '画像图谱', icon: Network },
  { id: 'context', label: '上下文包', icon: Brain },
  { id: 'governance', label: '治理审计', icon: ShieldCheck },
];

const navItems = [
  { label: '工作台', icon: Activity },
  { label: '用户画像', icon: UsersRound, active: true },
  { label: '数据源管理', icon: Database },
  { label: '上下文包', icon: Brain },
  { label: '智能体调试', icon: Bot },
  { label: '标签体系', icon: SlidersHorizontal },
  { label: '记忆图谱', icon: Network },
  { label: '触发器', icon: GitBranch },
  { label: '数据质量', icon: CheckCircle2 },
  { label: '权限管理', icon: LockKeyhole },
  { label: '系统设置', icon: ServerCog },
];

const users = [
  {
    id: 'U-10086',
    name: '李思睿',
    phone: '138 **** 8821',
    email: 'lisirui@zhiyun.com',
    role: '客户成功经理',
    department: '客户成功部',
    company: '北京智云科技有限公司',
    lifecycle: '活跃用户',
    tier: '企业版（年付）',
    seats: '38 / 50',
    mrr: '¥128,000 / 年',
    city: '北京',
    timezone: '中国标准时间',
    firstTouch: '2024-02-18',
    renewalDate: '2025-08-15（剩余108天）',
    lastSeen: '2025-04-29 15:42',
    health: '健康',
    healthScore: '82分',
    risk: '低',
    avatar: '李',
    accent: 'teal',
    summary:
      '李思睿是北京智云科技的客户成功负责人，近期重点关注报表分析、客户续费和工单响应效率。她偏好结构化、可追溯、能直接落到跟进动作的智能体回复。',
    tags: ['高价值客户', '决策影响者', '产品活跃用户'],
    preferences: [
      { label: '沟通偏好', value: '简明、给结论', icon: MessageSquareText },
      { label: '关注主题', value: '报表分析、续费', icon: Zap },
      { label: '界面密度', value: '紧凑表格式', icon: SlidersHorizontal },
      { label: '触达渠道', value: '飞书 + 企业微信', icon: Bell },
    ],
    facts: [
      {
        text: '近 30 天多次查看报表分析和导出相关能力。',
        type: '行为偏好',
        confidence: 0.95,
        source: '产品埋点中心',
        valid: '有效期：2025-04-29 起',
      },
      {
        text: '有 2 个进行中的工单，均与多维报表导出有关。',
        type: '服务事实',
        confidence: 0.92,
        source: '工单系统',
        valid: '有效期：2025-04-29 起',
      },
      {
        text: '续费窗口还剩 108 天，建议提前进入价值回顾节奏。',
        type: '经营信号',
        confidence: 0.89,
        source: 'CRM',
        valid: '有效期：2025-04-30 起',
      },
      {
        text: '偏好先看结论，再展开来源与明细证据。',
        type: '沟通偏好',
        confidence: 0.83,
        source: 'Zep 推理',
        valid: '有效期：2025-04-28 起',
      },
    ],
    sources: [
      { name: '飞书群聊', status: '已同步', count: 56 },
      { name: '产品埋点中心', status: '实时', count: 128 },
      { name: 'CRM', status: '已校验', count: 24 },
      { name: '工单系统', status: '已同步', count: 15 },
    ],
    events: [
      {
        id: 'evt_li_1',
        time: '2025-04-29 15:30',
        type: '用户需求',
        title: '在飞书群里提到希望导出多维报表',
        detail: '关联到报表分析主题，建议客户成功主动跟进导出模板。',
        source: '飞书群聊',
        tags: ['报表分析', '导出'],
        tone: 'violet',
      },
      {
        id: 'evt_li_2',
        time: '2025-04-29 10:15',
        type: '行为事件',
        title: '查看「仪表盘自定义配置」帮助文档',
        detail: '学习行为增强，可能与近期报表搭建任务相关。',
        source: '产品帮助中心',
        tags: ['学习行为'],
        tone: 'blue',
      },
      {
        id: 'evt_li_3',
        time: '2025-04-28 18:22',
        type: '工单',
        title: '工单 #T-20250428-001：报表导出失败',
        detail: '工单仍在处理中，需避免 Agent 给出已经解决的表述。',
        source: '工单系统',
        tags: ['报表导出', '处理中'],
        tone: 'orange',
      },
      {
        id: 'evt_li_4',
        time: '2025-04-27 09:41',
        type: '互动事件',
        title: '参加「数据分析进阶」线上培训',
        detail: '与报表分析和数据运营标签强相关。',
        source: '腾讯会议',
        tags: ['培训', '数据分析'],
        tone: 'green',
      },
    ],
  },
  {
    id: 'U-10087',
    name: '王宇航',
    phone: '186 **** 1024',
    email: 'wangyh@xingtu.cn',
    role: '产品负责人',
    department: '产品中心',
    company: '上海云途数字科技',
    lifecycle: '沉睡用户',
    tier: '专业版',
    seats: '12 / 20',
    mrr: '¥39,800 / 年',
    city: '上海',
    timezone: '中国标准时间',
    firstTouch: '2024-07-06',
    renewalDate: '2025-06-20（剩余52天）',
    lastSeen: '2025-04-27 18:08',
    health: '关注',
    healthScore: '64分',
    risk: '中',
    avatar: '王',
    accent: 'blue',
    summary:
      '王宇航负责产品规划，近期活跃度下降但仍在评估智能客服与用户分层能力。需要用更明确的价值证明和案例推动复访。',
    tags: ['产品负责人', '沉睡唤醒', '案例敏感'],
    preferences: [
      { label: '决策方式', value: '先看案例 ROI', icon: ShieldCheck },
      { label: '内容格式', value: '表格 + 证据链', icon: FileText },
      { label: '跟进节奏', value: '周报式摘要', icon: Clock3 },
      { label: '触达渠道', value: '钉钉工作台', icon: Bell },
    ],
    facts: [
      {
        text: '过去 7 天仅登录 1 次，核心页面停留明显下降。',
        type: '活跃度',
        confidence: 0.94,
        source: '产品埋点中心',
        valid: '有效期：2025-04-30 起',
      },
      {
        text: '最近两次沟通都询问过客服自动化的成功案例。',
        type: '需求信号',
        confidence: 0.9,
        source: '销售通话',
        valid: '有效期：2025-04-22 起',
      },
      {
        text: '偏好在周五收到一页纸项目进展摘要。',
        type: '沟通偏好',
        confidence: 0.86,
        source: '企业微信',
        valid: '有效期：2025-04-26 起',
      },
    ],
    sources: [
      { name: '销售通话', status: '已校验', count: 12 },
      { name: 'CRM', status: '已同步', count: 31 },
      { name: '产品埋点中心', status: '实时', count: 78 },
    ],
    events: [
      {
        id: 'evt_wang_1',
        time: '2025-04-30 09:18',
        type: '事实推理',
        title: '活跃度下降，建议进入唤醒队列',
        detail: '对比近 30 天访问频次后，系统标记为沉睡用户。',
        source: 'Zep 推理',
        tags: ['沉睡唤醒'],
        tone: 'orange',
      },
      {
        id: 'evt_wang_2',
        time: '2025-04-28 16:20',
        type: '数据接入',
        title: 'CRM 商机阶段更新为「方案评估」',
        detail: '商机仍在推进，但缺少近期产品互动。',
        source: 'CRM',
        tags: ['方案评估'],
        tone: 'blue',
      },
      {
        id: 'evt_wang_3',
        time: '2025-04-26 10:05',
        type: '沟通记录',
        title: '在企业微信询问行业案例',
        detail: '关注客服自动化在中大型团队中的落地收益。',
        source: '企业微信',
        tags: ['行业案例', 'ROI'],
        tone: 'violet',
      },
    ],
  },
  {
    id: 'U-10088',
    name: '陈佳怡',
    phone: '139 **** 7098',
    email: 'chenjy@weilai-tech.com',
    role: '运营专员',
    department: '增长运营',
    company: '广州袋鼠未来信息技术',
    lifecycle: '活跃用户',
    tier: '团队版',
    seats: '9 / 15',
    mrr: '¥18,600 / 年',
    city: '广州',
    timezone: '中国标准时间',
    firstTouch: '2025-01-11',
    renewalDate: '2026-01-10（剩余255天）',
    lastSeen: '2025-04-30 09:06',
    health: '健康',
    healthScore: '88分',
    risk: '低',
    avatar: '陈',
    accent: 'violet',
    summary:
      '陈佳怡负责增长运营，经常用用户分群和活动触达能力。适合向她推荐标签体系、自动化触发器和活动复盘模板。',
    tags: ['增长运营', '标签体系', '自动化触达'],
    preferences: [
      { label: '业务目标', value: '提升激活率', icon: Activity },
      { label: '证据形式', value: '漏斗 + 样例', icon: GitBranch },
      { label: '使用渠道', value: '产品内运营', icon: Globe2 },
      { label: '沟通风格', value: '直接给动作', icon: MessageSquareText },
    ],
    facts: [
      {
        text: '本周新建 4 个用户分群，并配置 2 个触达规则。',
        type: '行为事件',
        confidence: 0.88,
        source: '产品埋点中心',
        valid: '有效期：2025-04-30 起',
      },
      {
        text: '希望 Agent 能自动总结活动人群偏好。',
        type: '需求信号',
        confidence: 0.81,
        source: '对话记录',
        valid: '有效期：2025-04-30 起',
      },
      {
        text: '尚未接入企微客户标签，数据完整度存在缺口。',
        type: '数据缺口',
        confidence: 0.78,
        source: '集成日志',
        valid: '有效期：2025-04-29 起',
      },
    ],
    sources: [
      { name: '产品埋点中心', status: '实时', count: 128 },
      { name: '活动系统', status: '已同步', count: 16 },
      { name: '企微标签', status: '待接入', count: 0 },
    ],
    events: [
      {
        id: 'evt_chen_1',
        time: '2025-04-30 11:00',
        type: '沟通记录',
        title: '询问如何基于记忆做新手引导',
        detail: '希望不同生命周期用户看到不同的产品提示。',
        source: 'Zep Chat',
        tags: ['新手引导', '个性化'],
        tone: 'violet',
      },
      {
        id: 'evt_chen_2',
        time: '2025-04-30 10:30',
        type: '行为事件',
        title: '访问上下文包文档并邀请同事',
        detail: '说明团队开始评估 Agent 上下文协作方式。',
        source: '产品埋点中心',
        tags: ['文档', '邀请'],
        tone: 'blue',
      },
      {
        id: 'evt_chen_3',
        time: '2025-04-30 09:05',
        type: '事实推理',
        title: '识别为激活率提升场景',
        detail: '系统推断该用户关注生命周期运营。',
        source: 'Zep 推理',
        tags: ['激活率'],
        tone: 'green',
      },
    ],
  },
  {
    id: 'U-10089',
    name: '刘子墨',
    phone: '159 **** 3376',
    email: 'liuzm@rongdao.com',
    role: '研发工程师',
    department: '平台研发',
    company: '深圳星海互联科技',
    lifecycle: '流失风险',
    tier: '试用版',
    seats: '2 / 5',
    mrr: '¥0',
    city: '深圳',
    timezone: '中国标准时间',
    firstTouch: '2025-04-02',
    renewalDate: '试用剩余 5 天',
    lastSeen: '2025-04-30 08:42',
    health: '风险',
    healthScore: '42分',
    risk: '高',
    avatar: '刘',
    accent: 'red',
    summary:
      '刘子墨正在试用期内验证 API 和权限隔离能力。近期出现接入失败与成本疑虑，需要优先解决技术阻塞和安全问题。',
    tags: ['流失风险', 'API 接入', '权限隔离'],
    preferences: [
      { label: '关注点', value: 'API 稳定性', icon: Zap },
      { label: '风险点', value: '权限隔离', icon: AlertTriangle },
      { label: '集成方式', value: '后端 SDK', icon: Database },
      { label: '输出风格', value: '技术清单', icon: FileText },
    ],
    facts: [
      {
        text: '最近两次 SDK 调用出现鉴权失败。',
        type: '风险事实',
        confidence: 0.91,
        source: '接入日志',
        valid: '有效期：2025-04-30 起',
      },
      {
        text: '反复询问图谱检索是否支持租户级过滤。',
        type: '安全诉求',
        confidence: 0.88,
        source: '技术支持群',
        valid: '有效期：2025-04-29 起',
      },
      {
        text: '试用剩余 5 天，且未完成生产数据接入。',
        type: '商业风险',
        confidence: 0.82,
        source: 'CRM',
        valid: '有效期：2025-04-28 起',
      },
    ],
    sources: [
      { name: '接入日志', status: '异常', count: 19 },
      { name: '技术支持群', status: '实时', count: 27 },
      { name: 'CRM', status: '已同步', count: 5 },
    ],
    events: [
      {
        id: 'evt_liu_1',
        time: '2025-04-30 09:10',
        type: '沟通记录',
        title: '询问租户隔离和数据保留策略',
        detail: '建议智能体优先返回安全白皮书和 API 示例。',
        source: '技术支持群',
        tags: ['权限隔离', '安全'],
        tone: 'red',
      },
      {
        id: 'evt_liu_2',
        time: '2025-04-30 07:30',
        type: '数据接入',
        title: 'SDK 鉴权失败',
        detail: 'client_secret 配置错误导致接入中断。',
        source: '接入日志',
        tags: ['SDK', '鉴权失败'],
        tone: 'red',
      },
      {
        id: 'evt_liu_3',
        time: '2025-04-29 15:45',
        type: '事实推理',
        title: '标记为试用流失风险',
        detail: '由试用剩余时间、接入失败和安全疑虑共同触发。',
        source: 'Zep 推理',
        tags: ['流失风险'],
        tone: 'orange',
      },
    ],
  },
  {
    id: 'U-10090',
    name: '周雨欣',
    phone: '137 **** 6650',
    email: 'zhouyx@guanghuo.com',
    role: '市场经理',
    department: '市场部',
    company: '杭州微光科技有限公司',
    lifecycle: '沉睡用户',
    tier: '专业版',
    seats: '6 / 10',
    mrr: '¥29,800 / 年',
    city: '杭州',
    timezone: '中国标准时间',
    firstTouch: '2024-10-19',
    renewalDate: '2025-10-18（剩余171天）',
    lastSeen: '2025-04-25 16:20',
    health: '关注',
    healthScore: '58分',
    risk: '中',
    avatar: '周',
    accent: 'orange',
    summary:
      '周雨欣使用频率下降，但仍保留营销活动和标签复盘相关数据。适合用近期版本更新和活动模板唤醒。',
    tags: ['市场活动', '沉睡唤醒', '模板需求'],
    preferences: [
      { label: '内容偏好', value: '活动模板', icon: FileText },
      { label: '关注主题', value: '标签复盘', icon: SlidersHorizontal },
      { label: '沟通方式', value: '邮件摘要', icon: Bell },
      { label: '决策参考', value: '竞品对比', icon: Globe2 },
    ],
    facts: [
      {
        text: '最近一次登录后只查看了活动模板库。',
        type: '行为事件',
        confidence: 0.84,
        source: '产品埋点中心',
        valid: '有效期：2025-04-25 起',
      },
      {
        text: '过往高频使用活动复盘报表。',
        type: '使用偏好',
        confidence: 0.82,
        source: '历史行为',
        valid: '有效期：2025-04-21 起',
      },
    ],
    sources: [
      { name: '产品埋点中心', status: '已同步', count: 64 },
      { name: '邮件系统', status: '已同步', count: 22 },
      { name: 'CRM', status: '已校验', count: 9 },
    ],
    events: [
      {
        id: 'evt_zhou_1',
        time: '2025-04-25 16:20',
        type: '行为事件',
        title: '访问活动模板库',
        detail: '建议推送新版本活动复盘模板。',
        source: '产品埋点中心',
        tags: ['活动模板'],
        tone: 'blue',
      },
      {
        id: 'evt_zhou_2',
        time: '2025-04-24 09:00',
        type: '触达记录',
        title: '营销功能更新邮件已送达',
        detail: '邮件打开但未点击 CTA。',
        source: '邮件系统',
        tags: ['邮件', '未点击'],
        tone: 'orange',
      },
    ],
  },
];

const filters = ['全部', '活跃用户', '沉睡用户', '流失风险'];
const eventFilters = ['全部类型', '沟通记录', '用户需求', '行为事件', '事实推理', '数据接入', '工单'];

function classNames(...parts) {
  return parts.filter(Boolean).join(' ');
}

function confidence(value) {
  return `${Math.round(value * 100)}%`;
}

function getStatusClass(value) {
  if (value.includes('流失') || value === '高' || value === '风险') return 'churn-risk';
  if (value.includes('沉睡') || value === '中' || value === '关注') return 'sleeping';
  if (value.includes('潜在')) return 'prospect';
  return 'active';
}

function buildGraph(user, facts) {
  const topFacts = facts.slice(0, 4);
  return {
    nodes: [
      { id: 'user', label: user.name, sub: user.id, type: 'user', x: 50, y: 50 },
      { id: 'company', label: user.company.replace('有限公司', ''), sub: '所属客户', type: 'entity', x: 20, y: 26 },
      { id: 'role', label: user.role, sub: user.department, type: 'entity', x: 18, y: 70 },
      { id: 'tier', label: user.tier, sub: '当前套餐', type: 'source', x: 50, y: 18 },
      { id: 'source', label: user.sources[0].name, sub: '主要来源', type: 'source', x: 82, y: 28 },
      { id: 'risk', label: `${user.risk}风险`, sub: '经营信号', type: user.risk === '高' ? 'warning' : 'fact', x: 82, y: 70 },
      {
        id: 'fact-a',
        label: topFacts[0]?.type ?? '关键事实',
        sub: topFacts[0]?.text.slice(0, 8) ?? 'Zep 推理',
        type: 'fact',
        x: 50,
        y: 84,
      },
    ],
    edges: [
      { from: 'user', to: 'company', label: '属于' },
      { from: 'user', to: 'role', label: '担任' },
      { from: 'user', to: 'tier', label: '订阅' },
      { from: 'user', to: 'source', label: '来自' },
      { from: 'user', to: 'risk', label: '触发' },
      { from: 'user', to: 'fact-a', label: '关联' },
    ],
  };
}

function buildContextBlock(user, facts, revision) {
  return {
    用户ID: user.id,
    生成时间: `2025-04-30 22:${String(10 + revision).padStart(2, '0')}:00`,
    当前会话范围: '当前会话 + 用户级记忆图谱',
    主档案字段: {
      客户: user.company,
      联系人: user.name,
      生命周期: user.lifecycle,
      套餐: user.tier,
      城市: user.city,
      健康度: `${user.health} ${user.healthScore}`,
    },
    Zep用户图谱: {
      记忆摘要: user.summary,
      偏好: user.preferences.map((item) => item.value),
      关键事实: facts.slice(0, 4).map((fact) => ({
        类型: fact.type,
        事实: fact.text,
        置信度: confidence(fact.confidence),
        来源: fact.source,
        有效性: fact.valid,
      })),
    },
    检索策略: {
      方式: '语义检索 + BM25 + 图距离重排',
      约束: ['租户隔离', 'PII 脱敏', '来源可追溯', '过期事实过滤'],
    },
  };
}

function makeAgentAnswer(question, user, facts) {
  const fact = facts[0]?.text ?? user.summary;
  if (question.includes('流失') || question.includes('风险')) {
    return `${user.name} 当前风险等级为「${user.risk}」，健康度 ${user.healthScore}。建议优先处理最新阻塞：${fact} 回复时必须引用来源，并避免把处理中事项描述为已完成。`;
  }
  if (question.includes('推荐') || question.includes('跟进')) {
    return `建议围绕「${user.tags.join(' / ')}」跟进 ${user.name}。最强信号是：${fact} 话术上先给结论，再补充来源和下一步动作。`;
  }
  return `基于主档案库和 Zep 用户图谱，${user.name} 的上下文应包含：客户阶段「${user.lifecycle}」、健康度「${user.healthScore}」、主要偏好「${user.preferences[0].value}」。关键事实：${fact}`;
}

function getPersona(user) {
  const decision = user.preferences.find((item) => item.label.includes('决策') || item.label.includes('沟通'))?.value ?? user.preferences[0].value;
  const valueDriver = user.preferences.find((item) => item.label.includes('关注') || item.label.includes('业务') || item.label.includes('目标'))?.value ?? user.tags[0];
  const channel = user.preferences.find((item) => item.label.includes('渠道') || item.label.includes('触达'))?.value ?? '企业微信';
  const constraint = user.risk === '高' ? '权限、安全和接入稳定性' : user.risk === '中' ? '价值证明和复访节奏' : '效率提升和持续价值';
  const maturity = user.lifecycle === '活跃用户' ? '稳定使用，适合价值深化' : user.lifecycle === '流失风险' ? '试用受阻，需要人工介入' : '活跃下降，需要唤醒';

  return {
    archetype: user.role,
    decision,
    valueDriver,
    channel,
    constraint,
    maturity,
    stableTags: user.tags,
  };
}

function getIntent(user, facts, events) {
  const highRisk = user.risk === '高';
  const sleeping = user.lifecycle.includes('沉睡');
  const intentName = highRisk ? '排除接入阻塞' : sleeping ? '评估复访价值' : '推进续费价值回顾';
  const stage = highRisk ? '风险挽回' : sleeping ? '沉睡唤醒' : '评估方案';
  const urgency = highRisk ? '高' : sleeping ? '中' : '中';
  const confidence = highRisk ? 82 : sleeping ? 68 : 75;
  const nextAction = highRisk ? '安排技术支持排查 SDK 与权限问题' : sleeping ? '发送一页纸行业案例和 ROI 摘要' : '主动沟通续费方案与报表导出优化';
  const primaryTrigger = facts[0]?.text ?? events[0]?.title;

  return {
    name: intentName,
    stage,
    urgency,
    confidence,
    nextAction,
    primaryTrigger,
    activeTickets: events.filter((event) => event.type === '工单' || event.title.includes('失败')).length,
    recentSignals: events.slice(0, 3),
  };
}

function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">Z</div>
        <div>
          <strong>Zep 用户画像系统</strong>
          <span>企业智能体记忆平台</span>
        </div>
      </div>

      <nav className="side-nav" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button className={classNames('nav-button', item.active && 'is-active')} type="button" key={item.label}>
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="connection-card">
        <div className="status-orb">
          <CheckCircle2 size={18} />
        </div>
        <div>
          <strong>数据同步状态</strong>
          <span>已同步 · 1 分钟前</span>
        </div>
        <ChevronDown size={17} />
      </div>

      <div className="admin-card">
        <div className="avatar mini">张</div>
        <div>
          <strong>张明</strong>
          <span>超级管理员</span>
        </div>
        <MoreHorizontal size={17} />
      </div>
    </aside>
  );
}

function Topbar({ activeTab, onTabChange }) {
  return (
    <header className="topbar">
      <div>
        <h1>用户画像工作台</h1>
        <p>主档案库、Zep 记忆图谱与智能体上下文统一管理</p>
      </div>
      <div className="topbar-actions">
        <button className="env-select" type="button">
          默认工作区
          <ChevronDown size={16} />
        </button>
        <button className="env-select" type="button">
          <span className="live-dot" />
          生产环境
          <ChevronDown size={16} />
        </button>
        <label className="global-search">
          <Search size={17} />
          <input placeholder="全局搜索" />
          <kbd>⌘K</kbd>
        </label>
        <button className="icon-button" type="button" aria-label="通知">
          <Bell size={19} />
        </button>
        <button className="primary-action" type="button">
          <Plus size={18} />
          新增数据源
        </button>
      </div>
      <div className="tabbar" role="tablist" aria-label="用户画像工作区">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              className={classNames('tab-button', activeTab === tab.id && 'is-active')}
              type="button"
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              role="tab"
              aria-selected={activeTab === tab.id}
            >
              <Icon size={17} />
              {tab.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}

function UserRail({ selectedId, onSelect, query, setQuery, filter, setFilter }) {
  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return users.filter((user) => {
      const matchesQuery =
        !normalized ||
        [user.name, user.phone, user.email, user.company, user.role, user.tags.join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(normalized);
      const matchesFilter = filter === '全部' || user.lifecycle === filter;
      return matchesQuery && matchesFilter;
    });
  }, [query, filter]);

  return (
    <section className="panel user-rail" aria-label="用户列表">
      <div className="panel-title-row">
        <div>
          <h2>用户画像</h2>
          <span>共 {filteredUsers.length} / 328 位用户</span>
        </div>
        <button className="icon-button compact" type="button" aria-label="筛选用户">
          <Filter size={17} />
        </button>
      </div>

      <label className="search-field">
        <Search size={18} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索姓名 / 手机号 / 公司" />
      </label>

      <div className="filter-row" aria-label="生命周期筛选">
        {filters.map((item) => (
          <button
            className={classNames('filter-chip', filter === item && 'is-active')}
            type="button"
            key={item}
            onClick={() => setFilter(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="user-list">
        {filteredUsers.map((user) => (
          <button
            className={classNames('user-row', selectedId === user.id && 'is-selected')}
            type="button"
            key={user.id}
            onClick={() => onSelect(user.id)}
          >
            <div className={classNames('avatar', user.accent)}>{user.avatar}</div>
            <div className="user-row-copy">
              <strong>{user.name}</strong>
              <span>{user.company}</span>
              <small>{user.role}</small>
            </div>
            <div className="user-row-status">
              <span>{user.lastSeen.slice(5, 16)}</span>
              <em className={classNames('state-pill', getStatusClass(user.lifecycle))}>{user.lifecycle.replace('用户', '')}</em>
              <CircleDot className={classNames('health-dot', getStatusClass(user.health))} size={14} />
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function Field({ label, value }) {
  return (
    <div className="field">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PersonaCard({ title, icon: Icon, value, description }) {
  return (
    <div className="persona-card">
      <Icon size={18} />
      <span>{title}</span>
      <strong>{value}</strong>
      <p>{description}</p>
    </div>
  );
}

function ProfilePanel({ user, facts, events, onAddSignal }) {
  const persona = getPersona(user);
  const intent = getIntent(user, facts, events);

  return (
    <section className="panel profile-panel persona-intent-panel">
      <div className="panel-title-row">
        <div>
          <h2>用户画像总览</h2>
          <span>长期 Persona 与近期行为意图分层呈现</span>
        </div>
        <button className="outline-button" type="button">
          <Database size={17} />
          立即同步
        </button>
      </div>

      <div className="profile-identity">
        <div className={classNames('avatar hero', user.accent)}>{user.avatar}</div>
        <div>
          <div className="name-row">
            <h3>{user.name}</h3>
            <span className={classNames('state-pill', getStatusClass(user.lifecycle))}>{user.lifecycle}</span>
            <span className={classNames('state-pill', getStatusClass(user.risk))}>{user.risk}风险</span>
          </div>
          <p>{user.company}</p>
          <p>{user.role} · {user.department} · {user.phone}</p>
        </div>
      </div>

      <div className="profile-metrics">
        <Field label="客户阶段" value={user.lifecycle} />
        <Field label="健康度" value={`${user.health} ${user.healthScore}`} />
        <Field label="续费窗口" value={user.renewalDate} />
        <Field label="最近活跃" value={user.lastSeen} />
      </div>

      <div className="lens-grid">
        <section className="lens-panel persona-lens">
          <div className="lens-heading">
            <div>
              <span>A</span>
              <h3>长期画像 Persona</h3>
            </div>
            <em>相对稳定</em>
          </div>
          <p className="lens-summary">{user.summary}</p>
          <div className="persona-card-grid">
            <PersonaCard title="角色定位" icon={UserRound} value={persona.archetype} description={user.department} />
            <PersonaCard title="决策风格" icon={ShieldCheck} value={persona.decision} description="影响话术结构和证据粒度" />
            <PersonaCard title="价值驱动" icon={Sparkles} value={persona.valueDriver} description="长期关注的业务收益" />
            <PersonaCard title="主要约束" icon={AlertTriangle} value={persona.constraint} description="回答与推荐的边界条件" />
            <PersonaCard title="触达偏好" icon={Bell} value={persona.channel} description="适合的沟通渠道" />
            <PersonaCard title="产品成熟度" icon={Activity} value={persona.maturity} description="决定运营动作强度" />
          </div>
          <div className="tag-strip stable-tags">
            {persona.stableTags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </section>

        <section className="lens-panel intent-lens">
          <div className="lens-heading">
            <div>
              <span>B</span>
              <h3>近期行为与意图</h3>
            </div>
            <em>动态变化</em>
          </div>
          <div className="intent-hero">
            <div>
              <span>当前意图</span>
              <strong>{intent.name}</strong>
              <p>{intent.primaryTrigger}</p>
            </div>
            <div className={classNames('urgency-badge', getStatusClass(intent.urgency))}>
              <span>紧急度</span>
              <strong>{intent.urgency}</strong>
            </div>
          </div>
          <div className="intent-metrics">
            <Field label="意图阶段" value={intent.stage} />
            <Field label="意图置信度" value={`${intent.confidence}%`} />
            <Field label="活跃工单" value={`${intent.activeTickets} 个`} />
          </div>
          <div className="intent-progress">
            <span style={{ width: `${intent.confidence}%` }} />
          </div>
          <div className="recent-signal-list">
            {intent.recentSignals.map((event) => (
              <div key={event.id}>
                <span>{event.time.slice(5, 16)}</span>
                <strong>{event.title}</strong>
                <em>{event.source}</em>
              </div>
            ))}
          </div>
          <div className="next-action-box">
            <span>下一步建议</span>
            <strong>{intent.nextAction}</strong>
          </div>
        </section>
      </div>

      <div className="subsection-heading evidence-heading">
        <h3>关键证据</h3>
        <button className="text-button" type="button" onClick={onAddSignal}>
          <Plus size={16} />
          新增信号
        </button>
      </div>
      <div className="fact-list">
        {facts.slice(0, 3).map((fact) => (
          <div className="fact-row" key={`${fact.type}-${fact.text}`}>
            <CheckCircle2 size={17} />
            <div>
              <strong>{fact.text}</strong>
              <span>{fact.type} · {fact.source} · 置信度 {confidence(fact.confidence)}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function GraphPanel({ user, facts, expanded = false }) {
  const graph = buildGraph(user, facts);
  const nodeById = Object.fromEntries(graph.nodes.map((node) => [node.id, node]));

  return (
    <section className={classNames('panel graph-panel', expanded && 'expanded')}>
      <div className="panel-title-row">
        <div>
          <h2>Zep 用户记忆图谱</h2>
          <span>按时间、来源与实体关系组织用户上下文</span>
        </div>
        <div className="legend">
          <span><i className="legend-dot user" />用户</span>
          <span><i className="legend-dot entity" />实体</span>
          <span><i className="legend-dot fact" />事实</span>
          <span><i className="legend-dot source" />来源</span>
        </div>
      </div>

      <div className="graph-canvas" aria-label={`${user.name} 用户记忆图谱`}>
        <svg className="edge-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {graph.edges.map((edge) => {
            const from = nodeById[edge.from];
            const to = nodeById[edge.to];
            return <line key={`${edge.from}-${edge.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />;
          })}
        </svg>
        {graph.edges.map((edge) => {
          const from = nodeById[edge.from];
          const to = nodeById[edge.to];
          return (
            <span
              className="edge-label"
              key={`label-${edge.from}-${edge.to}`}
              style={{ left: `${(from.x + to.x) / 2}%`, top: `${(from.y + to.y) / 2}%` }}
            >
              {edge.label}
            </span>
          );
        })}
        {graph.nodes.map((node) => (
          <div
            className={classNames('graph-node', node.type)}
            key={node.id}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
          >
            {node.type === 'user' ? <div className={classNames('avatar graph-avatar', user.accent)}>{user.avatar}</div> : <Network size={20} />}
            <strong>{node.label}</strong>
            <span>{node.sub}</span>
          </div>
        ))}
      </div>

      <div className="graph-controls">
        <label>
          展开层级
          <select defaultValue="2">
            <option>1</option>
            <option>2</option>
            <option>3</option>
          </select>
        </label>
        <label>
          <input type="checkbox" defaultChecked />
          显示事实
        </label>
        <label>
          <input type="checkbox" defaultChecked />
          显示来源
        </label>
      </div>
    </section>
  );
}

function ContextWorkspace({ user, facts, revision, onRegenerate }) {
  const block = buildContextBlock(user, facts, revision);

  return (
    <section className="panel context-workspace">
      <div className="panel-title-row">
        <div>
          <h2>上下文包编排</h2>
          <span>主档案快照 + Zep 图谱检索 + 权限过滤</span>
        </div>
        <button className="outline-button" type="button" onClick={onRegenerate}>
          <RefreshCw size={17} />
          生成上下文
        </button>
      </div>

      <div className="context-builder-grid">
        <div className="retrieval-column">
          <h3>检索链路</h3>
          <div className="retrieval-step">
            <span>1</span>
            <div>
              <strong>读取主档案快照</strong>
              <p>客户阶段、套餐、健康度、续费窗口和权限范围。</p>
            </div>
          </div>
          <div className="retrieval-step">
            <span>2</span>
            <div>
              <strong>Zep 用户图谱检索</strong>
              <p>在当前会话和用户级记忆图谱中混合检索。</p>
            </div>
          </div>
          <div className="retrieval-step">
            <span>3</span>
            <div>
              <strong>治理规则过滤</strong>
              <p>租户隔离、敏感字段脱敏、过期事实剔除。</p>
            </div>
          </div>
        </div>
        <pre className="code-block">{JSON.stringify(block, null, 2)}</pre>
      </div>
    </section>
  );
}

function GovernanceWorkspace({ user }) {
  return (
    <section className="panel governance-workspace">
      <div className="panel-title-row">
        <div>
          <h2>治理审计</h2>
          <span>权限、来源、有效期与脱敏策略</span>
        </div>
        <button className="outline-button" type="button">
          <ShieldCheck size={17} />
          查看审计
        </button>
      </div>

      <div className="governance-grid">
        <div className="governance-item pass">
          <ShieldCheck size={20} />
          <strong>授权范围</strong>
          <span>允许使用产品行为、群聊摘要、工单与 CRM 字段。</span>
        </div>
        <div className="governance-item pass">
          <LockKeyhole size={20} />
          <strong>敏感信息处理</strong>
          <span>手机号脱敏展示，支付和合同原文不进入上下文包。</span>
        </div>
        <div className={classNames('governance-item', user.risk === '高' ? 'warn' : 'pass')}>
          <AlertTriangle size={20} />
          <strong>经营风险</strong>
          <span>{user.risk}风险，Agent 回复必须展示来源并保守措辞。</span>
        </div>
        <div className="governance-item pass">
          <GitBranch size={20} />
          <strong>来源追溯</strong>
          <span>{user.sources.length} 类数据源已挂载，可按来源回看原始记录。</span>
        </div>
      </div>

      <div className="source-table">
        {user.sources.map((source) => (
          <div className="source-row" key={source.name}>
            <Database size={17} />
            <strong>{source.name}</strong>
            <span>{source.count} 条记录</span>
            <em>{source.status}</em>
          </div>
        ))}
      </div>
    </section>
  );
}

function FactsInspector({ facts }) {
  return (
    <section className="panel facts-panel">
      <div className="panel-title-row">
        <div>
          <h2>事实检查器</h2>
          <span>查看置信度、来源和有效期</span>
        </div>
      </div>
      <div className="inspector-list">
        {facts.map((fact) => (
          <div className="inspector-row" key={`${fact.type}-${fact.source}-${fact.text}`}>
            <span className="fact-type">{fact.type}</span>
            <strong>{fact.text}</strong>
            <div>
              <em>{fact.source}</em>
              <span>{fact.valid}</span>
              <b>{confidence(fact.confidence)}</b>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ContextRail({ user, facts, events, revision, regenerating, onRegenerate }) {
  const [question, setQuestion] = useState('这个客户近期最值得跟进的点是什么？');
  const [answer, setAnswer] = useState('');
  const intent = getIntent(user, facts, events);
  const displayAnswer = answer || makeAgentAnswer(question, user, facts);

  function askAgent(event) {
    event.preventDefault();
    setAnswer(makeAgentAnswer(question, user, facts));
  }

  return (
    <aside className="right-rail">
      <section className="panel context-panel action-panel">
        <div className="panel-title-row">
          <div>
            <h2>智能行动建议</h2>
            <span>基于 Persona + 近期意图</span>
          </div>
          <button className="icon-button compact" type="button" onClick={onRegenerate} aria-label="重新生成上下文">
            <RefreshCw className={regenerating ? 'spin' : ''} size={17} />
          </button>
        </div>
        <div className="next-best-action">
          <span>下一步最佳动作</span>
          <strong>{intent.nextAction}</strong>
          <p>建议在 {user.risk === '高' ? '24 小时内' : '3 个工作日内'} 完成，并引用下方证据。</p>
        </div>
        <div className="reason-list">
          <strong>推荐理由</strong>
          <p>{intent.primaryTrigger}</p>
          <p>{user.summary}</p>
        </div>
      </section>

      <section className="panel context-panel">
        <div className="panel-title-row">
          <div>
            <h2>上下文包摘要</h2>
            <span>传给智能体的精简上下文</span>
          </div>
          <button className="icon-button compact" type="button" onClick={onRegenerate} aria-label="重新生成上下文">
            <RefreshCw className={regenerating ? 'spin' : ''} size={17} />
          </button>
        </div>
        <div className="context-meta">
          <span>当前包 · {user.name} - 企业上下文</span>
          <strong>{1240 + revision * 31} / 8k tokens</strong>
        </div>
        <div className="token-bar">
          <span style={{ width: `${18 + revision * 3}%` }} />
        </div>
        <div className="context-pack-summary">
          <div>
            <span>主档案</span>
            <strong>8 项字段</strong>
            <em>CRM / 主数据</em>
          </div>
          <div>
            <span>关键事实</span>
            <strong>{facts.length} 条</strong>
            <em>含来源与有效期</em>
          </div>
          <div>
            <span>偏好标签</span>
            <strong>{user.tags.length} 个</strong>
            <em>{user.tags[0]}</em>
          </div>
          <div>
            <span>治理规则</span>
            <strong>4 条启用</strong>
            <em>脱敏 / 隔离 / 过滤</em>
          </div>
        </div>
        <div className="context-evidence">
          <strong>关键证据</strong>
          {facts.slice(0, 2).map((fact) => (
            <p key={`${fact.type}-${fact.text}`}>{fact.text}</p>
          ))}
        </div>
        <button className="copy-button" type="button">
          <Copy size={16} />
          复制上下文
        </button>
      </section>

      <section className="panel agent-panel">
        <div className="panel-title-row">
          <div>
            <h2>智能体调试</h2>
            <span>使用当前上下文</span>
          </div>
          <Bot size={20} />
        </div>
        <form className="agent-form" onSubmit={askAgent}>
          <textarea value={question} onChange={(event) => setQuestion(event.target.value)} />
          <button className="primary-action full" type="submit">
            <Sparkles size={17} />
            询问智能体
          </button>
        </form>
        <div className="agent-answer">
          <strong>回答预览</strong>
          <p>{displayAnswer}</p>
          <span>置信度 · {user.risk === '高' ? '84%' : '92%'}</span>
        </div>
      </section>
    </aside>
  );
}

function Timeline({ events, filter, setFilter }) {
  const visibleEvents = events.filter((event) => filter === '全部类型' || event.type === filter);

  return (
    <section className="panel timeline-panel">
      <div className="panel-title-row">
        <div>
          <h2>事件 / 事实时间线</h2>
          <span>{visibleEvents.length} 条记录，按时间倒序</span>
        </div>
        <div className="timeline-actions">
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            {eventFilters.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <button className="icon-button compact" type="button" aria-label="时间线设置">
            <MoreHorizontal size={17} />
          </button>
        </div>
      </div>
      <div className="timeline-table">
        {visibleEvents.map((event) => (
          <div className="timeline-row" key={event.id}>
            <div className="time-cell">
              <strong>{event.time.slice(5, 16)}</strong>
              <span>{event.time.slice(0, 10)}</span>
            </div>
            <div className={classNames('event-icon', event.tone)}>
              {event.type === '沟通记录' || event.type === '用户需求' ? <MessageSquareText size={17} /> : <Layers3 size={17} />}
            </div>
            <div className="event-copy">
              <span>{event.type}</span>
              <strong>{event.title}</strong>
            </div>
            <p>{event.detail}</p>
            <div className="tag-cell">
              {event.tags.map((tag) => (
                <em key={tag}>{tag}</em>
              ))}
            </div>
            <div className="source-cell">
              <span className="source-dot" />
              {event.source}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Workspace({ activeTab, user, facts, events, revision, onRegenerate, onAddSignal }) {
  if (activeTab === 'graph') {
    return (
      <div className="center-stack">
        <GraphPanel user={user} facts={facts} expanded />
        <FactsInspector facts={facts} />
      </div>
    );
  }

  if (activeTab === 'context') {
    return <ContextWorkspace user={user} facts={facts} revision={revision} onRegenerate={onRegenerate} />;
  }

  if (activeTab === 'governance') {
    return <GovernanceWorkspace user={user} />;
  }

  return (
    <div className="profile-focus">
      <ProfilePanel user={user} facts={facts} events={events} onAddSignal={onAddSignal} />
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('profile');
  const [selectedId, setSelectedId] = useState(users[0].id);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('全部');
  const [eventFilter, setEventFilter] = useState('全部类型');
  const [revision, setRevision] = useState(0);
  const [regenerating, setRegenerating] = useState(false);
  const [mockFacts, setMockFacts] = useState([]);
  const [mockEvents, setMockEvents] = useState([]);

  const selectedUser = users.find((user) => user.id === selectedId) ?? users[0];
  const selectedFacts = useMemo(
    () => [...mockFacts.filter((fact) => fact.userId === selectedUser.id), ...selectedUser.facts],
    [mockFacts, selectedUser],
  );
  const timelineEvents = useMemo(
    () => [...mockEvents.filter((event) => event.userId === selectedUser.id), ...selectedUser.events],
    [mockEvents, selectedUser],
  );

  function regenerateContext() {
    setRegenerating(true);
    window.setTimeout(() => {
      setRevision((value) => value + 1);
      setRegenerating(false);
    }, 560);
  }

  function addMockSignal() {
    const injectedFact = {
      userId: selectedUser.id,
      text: `刚刚行为显示：${selectedUser.name}更偏好带来源和下一步动作的智能体回复。`,
      type: '沟通偏好',
      confidence: 0.87,
      source: 'Mock Zep 推理',
      valid: '有效期：2025-04-30 起',
    };
    const injectedEvent = {
      id: `mock_${Date.now()}`,
      userId: selectedUser.id,
      time: '2025-04-30 22:30',
      type: '事实推理',
      title: '新增模拟画像信号',
      detail: injectedFact.text,
      source: 'Mock Adapter',
      tags: ['沟通偏好', '来源追溯'],
      tone: 'green',
    };
    setMockFacts((items) => [injectedFact, ...items]);
    setMockEvents((items) => [injectedEvent, ...items]);
    setRevision((value) => value + 1);
  }

  return (
    <main className="app-shell">
      <Sidebar />
      <section className="main-shell">
        <Topbar activeTab={activeTab} onTabChange={setActiveTab} />

        <div className="workspace-grid">
          <UserRail
            selectedId={selectedUser.id}
            onSelect={setSelectedId}
            query={query}
            setQuery={setQuery}
            filter={filter}
            setFilter={setFilter}
          />
          <Workspace
            activeTab={activeTab}
            user={selectedUser}
            facts={selectedFacts}
            events={timelineEvents}
            revision={revision}
            onRegenerate={regenerateContext}
            onAddSignal={addMockSignal}
          />
          <ContextRail
            user={selectedUser}
            facts={selectedFacts}
            events={timelineEvents}
            revision={revision}
            regenerating={regenerating}
            onRegenerate={regenerateContext}
          />
          {activeTab !== 'profile' ? <Timeline events={timelineEvents} filter={eventFilter} setFilter={setEventFilter} /> : null}
        </div>
      </section>
    </main>
  );
}
