import type {
  BatchDevelopmentPlan,
  DeploymentRecord,
  DiscoverySyncSummary,
  DomainRecord,
  HubStore,
  PortfolioAuditReport,
  Project,
  ProjectClassification,
  ProjectGroup,
  ProjectRepositoryLink,
  ProjectServiceLink,
  RepositoryRecord,
} from './types.ts';

const NOW = '2026-12-25T05:11:13.000Z';

export interface MasterProjectCandidate {
  code: string;
  name: string;
  groupId: string;
  classification: ProjectClassification;
  descVi: string;
  descEn: string;
  needsReview: boolean;
  recommendedServices?: string[];
}

export const INITIAL_PROJECT_GROUPS: ProjectGroup[] = [
  { id: 'grp-platform', code: 'PLATFORM', name: 'Nền tảng lõi & Điều hành', nameEn: 'Core Platform & OS', description: 'TIM TECH HUB, NEXO ONE, TIM BOS, NEXA và hạ tầng điều phối.', createdAt: NOW },
  { id: 'grp-enterprise', code: 'ENTERPRISE', name: 'Doanh nghiệp & Văn phòng số', nameEn: 'Enterprise & Office', description: 'NEXO ERP, VinaOffice, NEXO VinaOffice Suite, BIZBOX, DOCMAC.', createdAt: NOW },
  { id: 'grp-hospitality', code: 'PROP_TRAVEL', name: 'Bất động sản & Du lịch', nameEn: 'PropTech & Travel', description: 'NESTRA, NESTRA Pro, NTRIP, NTRIP Pro, Malay House.', createdAt: NOW },
  { id: 'grp-commerce', code: 'COMMERCE', name: 'Thương mại, F&B & Nguồn hàng', nameEn: 'Commerce, F&B & Sourcing', description: 'ROAR Coffee, BAKERA, VietSource, PureOils, Sourcing, Pottery.', createdAt: NOW },
  { id: 'grp-health-edu', code: 'HEALTH_EDU', name: 'Y tế, Giáo dục & Nhân sự', nameEn: 'Health, EdTech & HR', description: 'DENHUB, VIVORA, Mama Care 360, Học Hành, ViecAI, TPCN.', createdAt: NOW },
  { id: 'grp-media-ai', code: 'MEDIA_AI', name: 'Nội dung, Sáng tạo & AI', nameEn: 'Media, Creative & AI', description: 'SOCIVI, VISTA24, iMix, FrameCam, Motion Studio, Luma, CUBE.', createdAt: NOW },
  { id: 'grp-investment', code: 'INVEST', name: 'Đầu tư & Cố vấn vốn', nameEn: 'Investment & Advisory', description: 'TIM Investment Holdings, AG Invest, AG Capital Advisory, AG.', createdAt: NOW },
  { id: 'grp-review', code: 'CANDIDATE', name: 'Hồ sơ ứng viên cần rà soát', nameEn: 'Candidates Pending Review', description: 'Các hồ sơ đang chờ đối chiếu GitHub/tài liệu trước khi chốt loại hình.', createdAt: NOW },
];

export const MASTER_44_CANDIDATES: MasterProjectCandidate[] = [
  { code: 'TIM001', name: 'TIM TECH HUB', groupId: 'grp-platform', classification: 'active_software', descVi: 'Nền tảng quản trị công nghệ tập trung và AI Software Factory của hệ sinh thái TIM.', descEn: 'Centralized technology OS and AI Software Factory for TIM.', needsReview: false, recommendedServices: ['github', 'vercel', 'gemini'] },
  { code: 'TIM002', name: 'NEXO ERP', groupId: 'grp-enterprise', classification: 'active_software', descVi: 'Hệ thống hoạch định nguồn lực doanh nghiệp tích hợp tài chính, kho và nhân sự.', descEn: 'Enterprise resource planning covering finance, inventory, and HR.', needsReview: false },
  { code: 'TIM003', name: 'VinaOffice', groupId: 'grp-enterprise', classification: 'active_software', descVi: 'Không gian làm việc, văn thư điện tử và quy trình phê duyệt nội bộ.', descEn: 'Digital workspace, e-documents, and approval workflows.', needsReview: false },
  { code: 'TIM004', name: 'NEXO VinaOffice Suite', groupId: 'grp-enterprise', classification: 'active_software', descVi: 'Bộ ứng dụng văn phòng số hợp nhất kết nối NEXO ERP và VinaOffice.', descEn: 'Unified digital office suite connecting NEXO ERP and VinaOffice.', needsReview: false },
  { code: 'TIM005', name: 'NEXO ONE', groupId: 'grp-platform', classification: 'active_software', descVi: 'Nền tảng lõi định danh, dữ liệu chủ và billing (ứng viên liên kết NEXO-One, NEXOONE-ASIA).', descEn: 'Core identity and billing platform (candidate links: NEXO-One, NEXOONE-ASIA).', needsReview: false },
  { code: 'TIM006', name: 'BIZBOX', groupId: 'grp-enterprise', classification: 'active_software', descVi: 'Bộ công cụ quản trị vận hành nhỏ gọn cho SME.', descEn: 'Lightweight operations toolkit for SMEs.', needsReview: false },
  { code: 'TIM007', name: 'TIM BOS', groupId: 'grp-platform', classification: 'needs_review', descVi: 'Hồ sơ hệ điều hành kinh doanh TIM BOS — chờ xác minh repository và phạm vi.', descEn: 'Business Operating System candidate — pending repository verification.', needsReview: true },
  { code: 'TIM008', name: 'TIM Investment Holdings', groupId: 'grp-investment', classification: 'business_project', descVi: 'Hồ sơ pháp nhân / danh mục đầu tư TIM Investment Holdings.', descEn: 'Holding and investment portfolio entity record.', needsReview: true },
  { code: 'TIM009', name: 'ROAR Coffee', groupId: 'grp-commerce', classification: 'active_software', descVi: 'Hệ sinh thái ROAR Coffee (gom các phiên bản repository ROAR Coffee để rà soát).', descEn: 'ROAR Coffee ecosystem (groups all ROAR Coffee repo versions).', needsReview: false },
  { code: 'TIM010', name: 'BAKERA', groupId: 'grp-commerce', classification: 'active_software', descVi: 'Nền tảng thương mại điện tử và chuỗi bánh thủ công.', descEn: 'Artisan bakery e-commerce platform.', needsReview: false },
  { code: 'TIM011', name: 'NEXA', groupId: 'grp-platform', classification: 'active_software', descVi: 'Nền tảng tự động hóa quy trình và điều phối tác vụ AI liên ứng dụng.', descEn: 'Workflow automation and AI orchestration layer.', needsReview: false },
  { code: 'TIM012', name: 'VietSource', groupId: 'grp-commerce', classification: 'active_software', descVi: 'Sàn kết nối nguồn hàng sản xuất Việt Nam với đối tác toàn cầu.', descEn: 'B2B sourcing marketplace for Vietnamese manufacturers.', needsReview: false },
  { code: 'TIM013', name: 'Mama Care 360', groupId: 'grp-health-edu', classification: 'needs_review', descVi: 'Hồ sơ ứng viên chăm sóc mẹ & bé — chờ kiểm tra mã nguồn và tài liệu.', descEn: 'Maternal care candidate — awaiting repo and spec verification.', needsReview: true },
  { code: 'TIM014', name: 'PureOils', groupId: 'grp-commerce', classification: 'needs_review', descVi: 'Hồ sơ dự án / thương hiệu tinh dầu PureOils — cần xác minh loại hình.', descEn: 'PureOils brand/commerce candidate — needs classification review.', needsReview: true },
  { code: 'TIM015', name: 'NESTRA', groupId: 'grp-hospitality', classification: 'active_software', descVi: 'Nền tảng bất động sản và lưu trú (liên kết song song với NESTRA Pro).', descEn: 'Property and hospitality platform (linked with NESTRA Pro).', needsReview: false },
  { code: 'TIM016', name: 'NESTRA Pro', groupId: 'grp-hospitality', classification: 'active_software', descVi: 'Phiên bản B2B vận hành chuỗi bất động sản liên kết với NESTRA.', descEn: 'B2B multi-property operator edition linked to NESTRA.', needsReview: false },
  { code: 'TIM017', name: 'NTRIP', groupId: 'grp-hospitality', classification: 'active_software', descVi: 'Nền tảng đặt tour và du lịch nội địa (liên kết song song với NTRIP Pro).', descEn: 'Travel booking platform (linked with NTRIP Pro).', needsReview: false },
  { code: 'TIM018', name: 'NTRIP Pro', groupId: 'grp-hospitality', classification: 'active_software', descVi: 'Phiên bản điều hành tour và đại lý B2B liên kết với NTRIP.', descEn: 'Tour operator B2B edition linked to NTRIP.', needsReview: false },
  { code: 'TIM019', name: 'Malay House', groupId: 'grp-hospitality', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Malay House — chờ xác minh vai trò dự án hay thương hiệu.', descEn: 'Malay House candidate — awaiting role verification.', needsReview: true },
  { code: 'TIM020', name: 'VIVORA', groupId: 'grp-health-edu', classification: 'active_software', descVi: 'Hệ sinh thái chăm sóc sức khỏe, lối sống và đặt lịch dịch vụ.', descEn: 'Wellness and lifestyle marketplace.', needsReview: false },
  { code: 'TIM021', name: 'DENHUB', groupId: 'grp-health-edu', classification: 'active_software', descVi: 'Nền tảng quản trị phòng khám nha khoa và lịch hẹn.', descEn: 'Dental clinic management platform.', needsReview: false },
  { code: 'TIM022', name: 'Học Hành', groupId: 'grp-health-edu', classification: 'active_software', descVi: 'Nền tảng học tập thích ứng EdTech và theo dõi tiến độ.', descEn: 'Adaptive EdTech learning platform.', needsReview: false },
  { code: 'TIM023', name: 'ViecAI', groupId: 'grp-health-edu', classification: 'active_software', descVi: 'Nền tảng tuyển dụng và kết nối việc làm ứng dụng AI.', descEn: 'AI-assisted recruitment platform.', needsReview: false },
  { code: 'TIM024', name: 'SOCIVI', groupId: 'grp-media-ai', classification: 'active_software', descVi: 'Nền tảng mạng xã hội & tự động hóa nội dung (ứng viên liên kết SocialFlow / V1 / V1.1).', descEn: 'Social automation platform (candidate links: SocialFlow variants).', needsReview: false },
  { code: 'TIM025', name: 'VISTA24', groupId: 'grp-media-ai', classification: 'active_software', descVi: 'Cổng thông tin tổng hợp, tin tức chuyên đề và phân tích dữ liệu.', descEn: 'Editorial news portal and thematic intelligence hub.', needsReview: false },
  { code: 'TIM026', name: 'iMix', groupId: 'grp-media-ai', classification: 'active_software', descVi: 'Ứng dụng sáng tạo nội dung (chờ xác minh liên kết repository Kairo-V1).', descEn: 'Creative multimedia app (verify Kairo-V1 repository link).', needsReview: false },
  { code: 'TIM027', name: 'Thông Tin Cà Phê', groupId: 'grp-commerce', classification: 'knowledge_system', descVi: 'Hồ sơ hệ thống tri thức / tin tức ngành cà phê — chờ kiểm tra nguồn.', descEn: 'Coffee industry knowledge system candidate.', needsReview: true },
  { code: 'TIM028', name: 'AG Invest', groupId: 'grp-investment', classification: 'business_project', descVi: 'Hồ sơ dự án đầu tư AG Invest — chờ rà soát liên kết với nhóm AG.', descEn: 'AG Invest business entity — needs verification.', needsReview: true },
  { code: 'TIM029', name: 'AG Capital Advisory', groupId: 'grp-investment', classification: 'business_project', descVi: 'Hồ sơ tư vấn vốn AG Capital Advisory — chờ rà soát tài liệu.', descEn: 'AG Capital Advisory — pending documentation.', needsReview: true },
  { code: 'TIM030', name: 'AG', groupId: 'grp-investment', classification: 'brand', descVi: 'Thương hiệu / nhóm dự án AG — chờ xác minh có phải thực thể cha hay không.', descEn: 'AG parent brand candidate — needs review.', needsReview: true },
  { code: 'TIM031', name: 'Pottery', groupId: 'grp-commerce', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Pottery — chưa đủ bằng chứng kỹ thuật/kinh doanh.', descEn: 'Pottery candidate — insufficient evidence.', needsReview: true },
  { code: 'TIM032', name: 'Sourcing', groupId: 'grp-commerce', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Sourcing — cần kiểm tra trùng lặp với VietSource.', descEn: 'Sourcing candidate — verify overlap with VietSource.', needsReview: true },
  { code: 'TIM033', name: 'FrameCam', groupId: 'grp-media-ai', classification: 'needs_review', descVi: 'Hồ sơ ứng viên FrameCam — chờ phát hiện repository.', descEn: 'FrameCam candidate — awaiting repo discovery.', needsReview: true },
  { code: 'TIM034', name: 'ARROW Cube Away', groupId: 'grp-review', classification: 'needs_review', descVi: 'Hồ sơ ứng viên game/ứng dụng ARROW Cube Away — chờ xác minh.', descEn: 'ARROW Cube Away candidate — awaiting verification.', needsReview: true },
  { code: 'TIM035', name: 'Triệu Phú Trẻ', groupId: 'grp-review', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Triệu Phú Trẻ — chờ xác minh loại hình.', descEn: 'Triệu Phú Trẻ candidate — pending classification.', needsReview: true },
  { code: 'TIM036', name: 'Motion Studio', groupId: 'grp-media-ai', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Motion Studio — chờ phát hiện repo/tài liệu.', descEn: 'Motion Studio candidate — pending repo discovery.', needsReview: true },
  { code: 'TIM037', name: 'Luma', groupId: 'grp-media-ai', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Luma — chờ xác minh.', descEn: 'Luma candidate — needs review.', needsReview: true },
  { code: 'TIM038', name: 'DOCMAC', groupId: 'grp-enterprise', classification: 'needs_review', descVi: 'Hồ sơ ứng viên DOCMAC — chờ kiểm tra mã nguồn và vai trò.', descEn: 'DOCMAC candidate — needs review.', needsReview: true },
  { code: 'TIM039', name: 'CUBE', groupId: 'grp-media-ai', classification: 'needs_review', descVi: 'Hồ sơ ứng viên CUBE — chờ kiểm tra trùng lặp với ARROW Cube Away.', descEn: 'CUBE candidate — verify overlap with ARROW Cube Away.', needsReview: true },
  { code: 'TIM040', name: 'Nét Việt', groupId: 'grp-review', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Nét Việt — chờ xác minh thương hiệu hay phần mềm.', descEn: 'Nét Việt candidate — needs review.', needsReview: true },
  { code: 'TIM041', name: 'AgriGrow', groupId: 'grp-review', classification: 'needs_review', descVi: 'Hồ sơ ứng viên AgriGrow — chờ xác minh.', descEn: 'AgriGrow candidate — needs review.', needsReview: true },
  { code: 'TIM042', name: 'TPCN', groupId: 'grp-health-edu', classification: 'needs_review', descVi: 'Hồ sơ ứng viên TPCN — chờ xác minh.', descEn: 'TPCN candidate — needs review.', needsReview: true },
  { code: 'TIM043', name: 'CV-TMN', groupId: 'grp-review', classification: 'needs_review', descVi: 'Hồ sơ ứng viên CV-TMN — chờ xác minh repository/tài liệu.', descEn: 'CV-TMN candidate — needs review.', needsReview: true },
  { code: 'TIM044', name: 'Biệt Mã', groupId: 'grp-review', classification: 'needs_review', descVi: 'Hồ sơ ứng viên Biệt Mã — chờ xác minh.', descEn: 'Biệt Mã candidate — needs review.', needsReview: true },
];

export const INITIAL_DISCOVERY_SYNC: DiscoverySyncSummary = {
  github: {
    owner: 'taminhnghia',
    lastSyncedAt: null,
    scope: 'not_synced',
    repoCount: 0,
    added: 0,
    updated: 0,
    unchanged: 0,
    lastMessage: 'Kiểm kê ban đầu ngày 25/12/2026 ghi nhận 84 repository (không giới hạn số lượng). Bấm "Đồng bộ GitHub" để quét dữ liệu thực tế từ API (tự động phân trang).',
  },
  vercel: {
    lastSyncedAt: null,
    status: 'not_connected',
    projectCount: 0,
    lastMessage: 'Chưa cấu hình VERCEL_TOKEN phía máy chủ. Sau khi cấp quyền, hệ thống sẽ đồng bộ danh sách project, preview URL, domain và tên biến môi trường.',
  },
};

export const INITIAL_REPOSITORIES: RepositoryRecord[] = [];
export const INITIAL_REPO_LINKS: ProjectRepositoryLink[] = [];
export const INITIAL_DEPLOYMENTS: DeploymentRecord[] = [];
export const INITIAL_DOMAINS: DomainRecord[] = [];
export const INITIAL_PORTFOLIO_AUDITS: PortfolioAuditReport[] = [];
export const INITIAL_BATCH_PLANS: BatchDevelopmentPlan[] = [];

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\u00C0-\u024f]/g, '');
}

/**
 * Idempotently upgrades existing store with TIM001-TIM044 Master Project Data
 * WITHOUT overwriting user-edited project fields.
 */
export function ensureMasterPortfolio(
  store: HubStore,
  buildReadiness: (status: Project['status']) => Project['readiness']
): HubStore {
  if (!Array.isArray(store.projectGroups) || store.projectGroups.length === 0) {
    store.projectGroups = structuredClone(INITIAL_PROJECT_GROUPS);
  }
  if (!Array.isArray(store.repositories)) store.repositories = [];
  if (!Array.isArray(store.projectRepositoryLinks)) store.projectRepositoryLinks = [];
  if (!Array.isArray(store.deployments)) store.deployments = [];
  if (!Array.isArray(store.domains)) store.domains = [];
  if (!Array.isArray(store.projectServices)) store.projectServices = [];
  if (!Array.isArray(store.portfolioAudits)) store.portfolioAudits = [];
  if (!Array.isArray(store.batchPlans)) store.batchPlans = [];
  if (!store.discoverySync) store.discoverySync = structuredClone(INITIAL_DISCOVERY_SYNC);

  // Merge TIM001-TIM044 idempotently
  for (const cand of MASTER_44_CANDIDATES) {
    const existing = store.projects.find(
      (p) => p.code.toUpperCase() === cand.code || normalizeName(p.name) === normalizeName(cand.name)
    );
    if (existing) {
      // Preserve ALL user-edited fields; only fill missing metadata
      if (!existing.classification) existing.classification = cand.classification;
      if (!existing.groupId) existing.groupId = cand.groupId;
      if (!/^TIM\d{3}$/.test(existing.code)) {
        existing.code = cand.code;
      }
      continue;
    }

    const status: Project['status'] = cand.needsReview ? 'NEEDS_REVIEW' : 'PLANNING';
    const newProject: Project = {
      id: `prj-${cand.code.toLowerCase()}`,
      code: cand.code,
      name: cand.name,
      description: cand.descVi,
      descriptionEn: cand.descEn,
      category: cand.needsReview ? 'Needs Review' : 'Platform',
      industry: 'Ecosystem Candidate',
      businessModel: cand.needsReview ? 'Chưa xác minh' : 'SaaS / Platform',
      owner: 'TIM',
      team: [],
      repository: '',
      domain: '',
      deploymentUrl: '',
      techStack: [],
      environments: ['development'],
      services: cand.recommendedServices || [],
      dependencies: [],
      version: cand.needsReview ? 'unverified' : '0.1.0',
      status,
      priority: cand.code === 'TIM001' ? 'critical' : cand.needsReview ? 'low' : 'medium',
      progress: 0, // Zero fake progress!
      budgetUsd: 0,
      operatingCostUsd: 0,
      tags: cand.needsReview ? ['Needs Review', 'Master44'] : ['Core', 'Master44'],
      favorite: cand.code === 'TIM001',
      templateId: 'tpl-custom',
      docsCount: 0,
      promptsCount: 0,
      customFields: [],
      lifecycleHistory: [
        {
          from: null,
          to: status,
          at: NOW,
          by: 'Master Portfolio Seed',
          note: `Khởi tạo hồ sơ ứng viên ${cand.code} (chờ rà soát bằng chứng).`,
        },
      ],
      readiness: buildReadiness(status),
      isDeleted: false,
      deletedAt: null,
      approvalRequiredForProd: true,
      classification: cand.classification,
      groupId: cand.groupId,
      createdAt: NOW,
      updatedAt: NOW,
    };
    store.projects.push(newProject);
  }

  // Ensure project_services normalized join table stays populated without overwriting existing entries
  const existingSvcKeys = new Set(store.projectServices.map((ps) => `${ps.projectId}:${ps.serviceId}`));
  const sharedIds = new Set(['github', 'vercel', 'supabase', 'cloudflare', 'gemini', 'sentry', 'upstash', 'n8n']);
  for (const p of store.projects) {
    for (const svcId of p.services) {
      const k = `${p.id}:${svcId}`;
      if (!existingSvcKeys.has(k)) {
        const svcLink: ProjectServiceLink = {
          id: `ps-${p.id}-${svcId}`,
          projectId: p.id,
          serviceId: svcId,
          isolation: sharedIds.has(svcId) ? 'shared' : 'dedicated',
          status: svcId === 'gemini' ? 'configured' : 'unconfigured',
          envKeysRequired: store.envVars.filter((e) => e.projectId === p.id).map((e) => e.key),
          updatedAt: NOW,
        };
        store.projectServices.push(svcLink);
        existingSvcKeys.add(k);
      }
    }
  }

  // Sort TIM001..TIM044 naturally at the top when viewing
  store.projects.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  return store;
}
