const filters = document.querySelectorAll('.filter');
const frameworkRows = document.querySelectorAll('.framework-table tbody tr');
const usecases = document.querySelectorAll('.usecase');
const recommendation = document.querySelector('#recommendation');
const progressBar = document.querySelector('#progressBar');
const menuButton = document.querySelector('.menu-button');
const siteNav = document.querySelector('#siteNav');

const recommendations = {
  personal: {
    title: 'Mem0 或 Supermemory + 结构化偏好表 + 用户可管理记忆',
    body:
      '个人助手最怕“记错人”和“忘不掉”。先把偏好、长期目标和敏感项建成可编辑 profile，再用语义检索补充近期经历。',
    bullets: ['必须有：记忆查看、删除、临时会话、敏感信息过滤。', '谨慎使用：自动保存用户隐私、永久化一次性偏好。'],
  },
  coding: {
    title: '文件化 procedural memory + LangGraph/Deep Agents + 项目级审计日志',
    body:
      'Coding agent 需要记住仓库约定、失败命令、设计决策和待办，而不是只记用户偏好。文件化记忆更容易被版本控制和 code review。',
    bullets: ['必须有：按仓库隔离、来源行号、失败记录、可编辑规则。', '谨慎使用：跨项目共享未经确认的“经验”。'],
  },
  support: {
    title: 'Zep/Graphiti 或 Cognee + CRM 结构化状态 + 严格租户隔离',
    body:
      '客服记忆常常涉及客户、工单、合同和历史承诺。图谱与结构化字段能处理关系和时间变化，向量检索负责补充语义召回。',
    bullets: ['必须有：权限过滤、事实时间戳、冲突合并、可追溯来源。', '谨慎使用：把客户投诉摘要永久化为事实。'],
  },
  enterprise: {
    title: 'Cognee / LlamaIndex / Redis 向量与 JSON 组合',
    body:
      '企业知识 agent 的核心是可引用、可更新、可审计。RAG 解决文档召回，结构化 memory 解决项目状态与人员偏好。',
    bullets: ['必须有：文档版本、权限继承、引用片段、定期重建索引。', '谨慎使用：没有来源的“组织常识”。'],
  },
  sim: {
    title: 'Generative Agents 式 memory stream + reflection + temporal graph',
    body:
      '多 agent 仿真需要事件流、反思、计划和社会关系。它更像小型世界模型，不能只靠最近对话窗口。',
    bullets: ['必须有：事件时间线、实体关系、反思节奏、全局一致性检查。', '谨慎使用：无边界的自我修改和互相污染。'],
  },
};

filters.forEach((button) => {
  button.addEventListener('click', () => {
    const filter = button.dataset.filter;
    filters.forEach((item) => item.classList.toggle('active', item === button));
    frameworkRows.forEach((row) => {
      row.classList.toggle('is-hidden', filter !== 'all' && row.dataset.type !== filter);
    });
  });
});

function setRecommendation(key) {
  const data = recommendations[key];
  recommendation.innerHTML = `
    <span>推荐组合</span>
    <h3>${data.title}</h3>
    <p>${data.body}</p>
    <ul>
      ${data.bullets.map((item) => `<li>${item}</li>`).join('')}
    </ul>
  `;
}

usecases.forEach((button) => {
  button.addEventListener('click', () => {
    usecases.forEach((item) => {
      const isActive = item === button;
      item.classList.toggle('active', isActive);
      item.setAttribute('aria-selected', String(isActive));
    });
    setRecommendation(button.dataset.case);
  });
});

menuButton.addEventListener('click', () => {
  const open = document.body.classList.toggle('nav-open');
  menuButton.setAttribute('aria-expanded', String(open));
});

siteNav.addEventListener('click', (event) => {
  if (event.target.matches('a')) {
    document.body.classList.remove('nav-open');
    menuButton.setAttribute('aria-expanded', 'false');
  }
});

window.addEventListener(
  'scroll',
  () => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const progress = scrollable > 0 ? window.scrollY / scrollable : 0;
    progressBar.style.width = `${Math.min(progress * 100, 100)}%`;
  },
  { passive: true },
);
