import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Building2,
  Calendar,
  Check,
  ClipboardList,
  Package,
  Printer,
  Shield,
} from 'lucide-react';
import { AuthUser, BillingCycle, PlanId } from '../types';
import { PLATFORM_PLANS } from '../data/plans';
import { formatRub } from '../utils/calculations';
import heroWorkspaceImg from '../assets/images/hero_bisflow_workspace_1796125443429.jpg';
import audienceRetailImg from '../assets/images/audience_retail_studio_1796125444376.jpg';
import audienceWorkshopImg from '../assets/images/audience_craft_workshop_1796125444215.jpg';

interface LandingPageProps {
  currentUser: AuthUser | null;
  onOpenAuth: (mode: 'login' | 'register', plan?: PlanId) => void;
  onOpenWorkspace: () => void;
}

type FeatureModuleId = 'catalog' | 'orders' | 'finance' | 'clients_calendar' | 'docs_telegram';

interface FeatureModuleSpec {
  id: FeatureModuleId;
  tabLabel: string;
  index: string;
  title: string;
  summary: string;
  mechanics: { heading: string; detail: string }[];
  previewTitle: string;
  previewSubtitle: string;
  previewRows: { col1: string; col2: string; col3: string; accent?: 'emerald' | 'amber' | 'rose' }[];
  previewFooter: string;
}

const FEATURE_MODULES: FeatureModuleSpec[] = [
  {
    id: 'catalog',
    tabLabel: 'Каталог и склад',
    index: '01',
    title: 'Единый справочник товаров и услуг с маржинальностью и остатками',
    summary:
      'Храните товары, комплекты и услуги в одной структуре. Для каждой позиции задаются артикул, категория, единица измерения, розничная цена и закупочная себестоимость — система сама рассчитывает маржу в процентах и подсвечивает остатки ниже 3 штук.',
    mechanics: [
      {
        heading: 'Массовый импорт и экспорт Excel (.xlsx / .csv)',
        detail:
          'Скачайте готовый шаблон, загрузите до 300 позиций за раз или выгрузите актуальный прайс-лист с остатками и себестоимостью.',
      },
      {
        heading: 'Учёт товаров и услуг в одной базе',
        detail:
          'Для физических товаров включите складской остаток (шт., уп., кг), а для доставки, монтажа или консультаций отключите списание.',
      },
      {
        heading: 'Автоматический контроль маржи',
        detail:
          'При редактировании цены вы сразу видите чистую прибыль с одной единицы и процент наценки до попадания товара в заказ.',
      },
      {
        heading: 'Быстрое скрытие сезонных позиций',
        detail:
          'Архивируйте временно недоступные товары в один клик — они не будут мешать менеджеру при сборке новых заказов, но сохранятся в истории.',
      },
    ],
    previewTitle: 'Каталог · НордКрафт',
    previewSubtitle: 'Артикул, себестоимость, маржа и остаток',
    previewRows: [
      { col1: 'NC-OAK-120 · Полка дуб 120 см', col2: '9 400 ₽ / себест. 4 200 ₽', col3: '55% · ост. 9 шт', accent: 'emerald' },
      { col1: 'NC-TBL-01 · Столик «Фьорд»', col2: '24 500 ₽ / себест. 11 800 ₽', col3: '52% · ост. 3 шт', accent: 'amber' },
      { col1: 'NC-GIFT-01 · Подарочный бокс', col2: '6 200 ₽ / себест. 2 850 ₽', col3: '54% · ост. 12 шт', accent: 'emerald' },
      { col1: 'NC-MNT-01 · Монтаж на объекте', col2: '2 800 ₽ / себест. 1 400 ₽', col3: 'Услуга · без остатка' },
    ],
    previewFooter: 'Импорт прайса из Excel занимает менее 15 секунд',
  },
  {
    id: 'orders',
    tabLabel: 'Конструктор заказов',
    index: '02',
    title: 'Сборка заказа за 30 секунд с гибкими оплатами и расходами',
    summary:
      'Выбирайте товары из каталога компании, добавляйте индивидуальные позиции прямо в карточке, указывайте скидки, стоимость доставки и комиссию канала продаж. История частичных оплат и остаток долга считаются автоматически.',
    mechanics: [
      {
        heading: 'Индивидуальные позиции без засорения каталога',
        detail:
          'Если клиент заказал нестандартный размер или разовую работу, добавьте произвольную строку с собственной ценой и себестоимостью.',
      },
      {
        heading: 'Поэтапные оплаты и контроль предоплат',
        detail:
          'Фиксируйте аванс 50%, доплату при получении, способ оплаты (карта, наличные, безнал, онлайн) и дату каждого платежа.',
      },
      {
        heading: 'Сквозные статусы и исполнители',
        detail:
          'Проводите заказ по этапам «Новый → Подтверждён → В работе → В доставке → Выполнен» с назначением менеджера и курьера.',
      },
      {
        heading: 'Расходы внутри конкретного заказа',
        detail:
          'Привязывайте затраты на упаковку, доставку или подрядчика напрямую к номеру заказа, чтобы видеть реальную прибыль по сделке.',
      },
    ],
    previewTitle: 'Заказ №NC-1002 · ООО «АртПодарок»',
    previewSubtitle: 'B2B-сделка · Предоплата 50% · В работе',
    previewRows: [
      { col1: 'Подарочный бокс «Сканди Дом» × 10', col2: '62 000 ₽', col3: 'Скидка 10%' },
      { col1: 'Лазерная гравировка логотипа × 10', col2: '15 000 ₽', col3: 'Услуга' },
      { col1: 'Итого к оплате / Оплачено', col2: '69 300 ₽ / 35 000 ₽', col3: 'Долг 34 300 ₽', accent: 'amber' },
      { col1: 'Чистая прибыль по сделке', col2: 'Себест. + упаковка 35 400 ₽', col3: '+33 900 ₽ (48.9%)', accent: 'emerald' },
    ],
    previewFooter: 'Смена статуса и оплаты доступна прямо из общей таблицы заказов',
  },
  {
    id: 'finance',
    tabLabel: 'Финансы и прибыль',
    index: '03',
    title: 'Реальный P&L малого бизнеса вместо приблизительных подсчётов',
    summary:
      'В разделе финансов собирается полная картина по выбранному месяцу или за всё время: общая выручка, фактически поступившие деньги, дебиторская задолженность, себестоимость товаров, комиссии каналов и постоянные расходы.',
    mechanics: [
      {
        heading: 'Автоматический вычет себестоимости (COGS)',
        detail:
          'Если по заказу не занесён ручной расход на закупку, система подтягивает себестоимость из товарных позиций без двойного учёта.',
      },
      {
        heading: 'Учёт постоянных и переменных расходов',
        detail:
          'Ведите книгу затрат по 8 категориям: закупка, персонал, логистика, реклама, комиссии площадок, упаковка, аренда и прочее.',
      },
      {
        heading: 'Разбивка выручки по каналам продаж',
        detail:
          'Сравнивайте эффективность сайта, мессенджеров, маркетплейсов, Авито и B2B-продаж с учётом комиссий каждой площадки.',
      },
      {
        heading: 'Список неоплаченных заказов на виду',
        detail:
          'Отдельный блок показывает все заказы с остатком долга, чтобы вы не забывали выставить счёт или напомнить клиенту о доплате.',
      },
    ],
    previewTitle: 'Финансовый отчёт · Текущий месяц',
    previewSubtitle: 'Выручка, структура затрат и чистая прибыль',
    previewRows: [
      { col1: 'Выручка (выполненные и активные)', col2: '145 715 ₽', col3: 'Поступило 95 815 ₽', accent: 'emerald' },
      { col1: 'Ожидает доплаты от клиентов', col2: '49 900 ₽', col3: '2 заказа с долгом', accent: 'amber' },
      { col1: 'Себестоимость и операционные расходы', col2: '94 250 ₽', col3: 'Закупка + аренда + реклама' },
      { col1: 'Чистая прибыль за период', col2: 'Маржа 35.3%', col3: '+51 465 ₽', accent: 'emerald' },
    ],
    previewFooter: 'Данные пересчитываются мгновенно при изменении любого заказа или расхода',
  },
  {
    id: 'clients_calendar',
    tabLabel: 'Клиенты и календарь',
    index: '04',
    title: 'Автоматическая база клиентов и наглядный график отгрузок',
    summary:
      'Вам не нужно вручную переносить контакты покупателей в отдельную таблицу. При сохранении заказа BisFlow находит клиента по номеру телефона или создаёт новую карточку, а дата сдачи сразу попадает в календарь команды.',
    mechanics: [
      {
        heading: 'История покупок и LTV по каждому клиенту',
        detail:
          'Открывая карточку клиента, вы видите сумму всех заказов, средний чек, адреса доставок, Telegram и список прошлых покупок.',
      },
      {
        heading: 'Сегментация клиентской базы',
        detail:
          'Разделяйте покупателей на физлица, B2B-компании, оптовых клиентов и партнёров — фильтруйте базу и оформляйте повторный заказ в 1 клик.',
      },
      {
        heading: 'Помесячный календарь с загрузкой дня',
        detail:
          'Каждая ячейка календаря показывает число заказов, время сдачи и общую сумму дня — удобно планировать производство и курьеров.',
      },
      {
        heading: 'Создание заказа прямо на выбранную дату',
        detail:
          'Выберите свободный день в календаре и нажмите «Новый заказ» — дата отгрузки подставится автоматически.',
      },
    ],
    previewTitle: 'График отгрузок и клиентская база',
    previewSubtitle: 'Связанные карточки без двойного ввода данных',
    previewRows: [
      { col1: 'Сегодня · 12:00 · NC-1002', col2: 'ООО «АртПодарок»', col3: '69 300 ₽ · В работе', accent: 'amber' },
      { col1: 'Завтра · 19:00 · NC-1003', col2: 'Сергей Белов (повторный)', col3: '15 400 ₽ · Оплачен', accent: 'emerald' },
      { col1: 'Через 2 дня · 15:30 · NC-1004', col2: 'Анна Громова (новый клиент)', col3: '13 200 ₽ · Новый' },
      { col1: 'Студия «Линия» · B2B-клиент', col2: 'Заказов: 4 · Средний чек 41 200 ₽', col3: 'LTV 164 800 ₽', accent: 'emerald' },
    ],
    previewFooter: 'Автопоиск клиента по телефону работает прямо во время заполнения заказа',
  },
  {
    id: 'docs_telegram',
    tabLabel: 'Документы и Telegram',
    index: '05',
    title: 'Печатные бланки А4, реестры Excel и оповещения в Telegram',
    summary:
      'Подготовьте аккуратный документ для клиента с реквизитами вашей компании или распечатайте сборочный лист для цеха без цен. Отправляйте сводки по заказам в рабочий чат Telegram одним нажатием.',
    mechanics: [
      {
        heading: 'Два режима печати А4 из каждой карточки заказа',
        detail:
          '«Для клиента» — с реквизитами, ИНН, итогами и статусом оплаты. «Сборочный лист» — позиции, количества, адрес и внутренние заметки.',
      },
      {
        heading: 'Помесячная выгрузка реестра заказов в Excel',
        detail:
          'Один клик формирует .xlsx-файл со всеми заказами месяца, суммами, статусами оплат и расходами для бухгалтера или партнёров.',
      },
      {
        heading: 'Интеграция с Telegram-ботом компании',
        detail:
          'Настройте автоматическую отправку карточек новых заказов и смен статусов оплаты в чат менеджеров или курьеров.',
      },
      {
        heading: 'Гибкие справочники под ваш бизнес',
        detail:
          'Настраивайте собственные каналы продаж, статусы заказов, статусы оплат и статьи расходов прямо в настройках компании.',
      },
    ],
    previewTitle: 'Исходящие документы и уведомления',
    previewSubtitle: 'Готово к печати, бухгалтерии и чату команды',
    previewRows: [
      { col1: 'Бланк заказа А4 (для клиента)', col2: 'Реквизиты, ИНН, состав, скидка', col3: 'Готов к печати / PDF' },
      { col1: 'Сборочный лист А4 (внутренний)', col2: 'Артикулы, кол-во, комментарий цеху', col3: 'Без закупочных цен' },
      { col1: 'Реестр заказов за месяц (.xlsx)', col2: 'Заказы + оплаты + книга расходов', col3: 'Выгрузка в 1 клик', accent: 'emerald' },
      { col1: 'Telegram-бот · Рабочий чат', col2: 'Новые заказы и смена оплаты', col3: 'Авто-отправка', accent: 'emerald' },
    ],
    previewFooter: 'Печатные формы автоматически подставляют название, телефон и ИНН вашей компании',
  },
];

const COMPARISON_ROWS: {
  label: string;
  start: string;
  business: string;
  pro: string;
}[] = [
  { label: 'Товаров и услуг в каталоге', start: 'До 50 позиций', business: 'До 150 позиций', pro: 'Безлимит' },
  { label: 'Заказов в месяц', start: 'До 10 заказов', business: 'До 50 заказов', pro: 'Безлимит' },
  { label: 'Сотрудников (менеджеры и исполнители)', start: 'До 1 сотрудника', business: 'До 10 сотрудников', pro: 'До 20 сотрудников' },
  { label: 'Telegram-уведомления и интеграции', start: '—', business: 'Включено', pro: 'Включено' },
  { label: 'Импорт прайса и экспорт Excel', start: 'Включено', business: 'Включено', pro: 'Включено' },
  { label: 'Финансы, расходы и чистая прибыль', start: 'Включено', business: 'Включено', pro: 'Включено' },
  { label: 'Печать А4 (бланк + сборочный лист)', start: 'Включено', business: 'Включено', pro: 'Включено' },
  { label: 'Гибкие справочники CRM', start: 'Включено', business: 'Включено', pro: 'Включено' },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  currentUser,
  onOpenAuth,
  onOpenWorkspace,
}) => {
  const [activeModuleId, setActiveModuleId] = useState<FeatureModuleId>('catalog');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [retailImgFailed, setRetailImgFailed] = useState(false);
  const [workshopImgFailed, setWorkshopImgFailed] = useState(false);

  const activeModule =
    FEATURE_MODULES.find((m) => m.id === activeModuleId) || FEATURE_MODULES[0];

  const handlePrimaryCta = () => {
    if (currentUser) {
      onOpenWorkspace();
    } else {
      onOpenAuth('login');
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#faf9f6] text-[#111827] selection:bg-emerald-100 selection:text-emerald-950">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#faf9f6]/95 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span className="w-7 h-7 rounded-md bg-[#111827] text-white text-xs font-bold flex items-center justify-center">
              BF
            </span>
            BisFlow
          </a>

          <nav className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-stone-600">
            <a
              href="#features"
              className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Возможности
            </a>
            <a
              href="#audience"
              className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Для кого
            </a>
            <a
              href="#pricing"
              className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Тарифы
            </a>
            <a
              href="#demo"
              className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Тестовый доступ
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-md bg-[#111827] text-white text-xs sm:text-sm font-semibold hover:bg-stone-800 transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0"
            >
              {currentUser
                ? currentUser.role === 'platform_admin'
                  ? 'Панель ADMIN'
                  : 'Открыть CRM'
                : 'Войти'}
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="pt-8 pb-12 sm:pt-16 sm:pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 min-w-0 flex flex-col justify-center space-y-4 sm:space-y-6">
              <div className="text-xs font-semibold text-emerald-800 tracking-wide">
                Облачная CRM-платформа для малого бизнеса
              </div>

              <h1 className="text-[26px] sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#111827] leading-[1.14] sm:leading-[1.08] [text-wrap:balance] break-words">
                Порядок в товарах, заказах и деньгах вашей компании
              </h1>

              <p className="text-sm sm:text-base lg:text-lg text-stone-600 leading-relaxed max-w-xl">
                Подключите компанию за пару минут, загрузите каталог товаров или услуг из Excel и
                ведите весь цикл продаж в единой системе: от заявки и предоплаты до печати накладной
                и отчёта по чистой прибыли.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    currentUser ? onOpenWorkspace() : onOpenAuth('register', 'start')
                  }
                  className="w-full sm:w-auto px-5 py-3 rounded-md bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2 text-center"
                >
                  <span>
                    {currentUser ? 'Перейти в рабочее пространство' : 'Создать компанию бесплатно'}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <a
                  href="#pricing"
                  className="w-full sm:w-auto px-5 py-3 rounded-md border border-stone-300 text-stone-800 text-sm font-semibold hover:bg-stone-100 transition-colors text-center"
                >
                  Посмотреть тарифы
                </a>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1.5 text-xs text-stone-500">
                <span>Вход по логину и паролю</span>
                <span aria-hidden="true">·</span>
                <span>Бесплатный тариф «Старт»</span>
                <span aria-hidden="true">·</span>
                <span>Готовая демо-компания</span>
              </div>
            </div>

            <div className="lg:col-span-6 min-w-0">
              <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-stone-100 h-full min-h-[220px] sm:min-h-[300px] lg:min-h-[380px]">
                {!heroImgFailed ? (
                  <img
                    src={heroWorkspaceImg}
                    alt="Рабочее пространство предпринимателя с системой BisFlow"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-stone-100 to-stone-200 flex flex-col items-center justify-center p-8 text-center">
                    <Building2 className="w-10 h-10 text-emerald-700 mb-3" />
                    <div className="text-base font-bold text-stone-900">
                      Единое рабочее пространство BisFlow
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column quantitative proof strip below hero split */}
          <div className="mt-8 sm:mt-12 pt-6 sm:pt-8 border-t border-stone-200 grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-[#111827] font-mono tabular-nums">
                5 модулей
              </div>
              <div className="text-xs text-stone-500 mt-1 leading-relaxed">
                Каталог, заказы, клиенты, календарь и финансы в одном окне
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-[#111827] font-mono tabular-nums">
                До 20
              </div>
              <div className="text-xs text-stone-500 mt-1 leading-relaxed">
                Сотрудников в компании: менеджеры, курьеры и мастера
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-[#111827] font-mono tabular-nums">
                0 ₽
              </div>
              <div className="text-xs text-stone-500 mt-1 leading-relaxed">
                Базовый тариф «Старт» без срока действия для малого объёма
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-bold text-[#111827] font-mono tabular-nums">
                14 дней
              </div>
              <div className="text-xs text-stone-500 mt-1 leading-relaxed">
                Пробный период на тарифах «Бизнес» и «Профи» без привязки карты
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Deep-Dive Interactive Capabilities Section (Zero Repetition) */}
      <section id="features" className="py-12 sm:py-24 bg-white border-y border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mb-7 sm:mb-10">
            <div className="text-xs font-semibold text-emerald-800 mb-1.5 sm:mb-2">
              Подробно о возможностях
            </div>
            <h2 className="text-xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#111827] [text-wrap:balance] leading-tight">
              Пять рабочих инструментов, которые связаны между собой
            </h2>
            <p className="text-sm sm:text-base text-stone-600 mt-2.5 sm:mt-3 leading-relaxed">
              Переключайте модули ниже, чтобы увидеть конкретные поля, расчёты и сценарии работы
              внутри BisFlow — без общих фраз.
            </p>
          </div>

          {/* Interactive Module Tabs */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 bg-stone-100 rounded-lg mb-6 sm:mb-8 w-full sm:w-fit max-w-full">
            {FEATURE_MODULES.map((mod) => {
              const active = mod.id === activeModuleId;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveModuleId(mod.id)}
                  className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-md text-[11px] sm:text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-stone-600 hover:text-[#111827]'
                  }`}
                >
                  {mod.index}. {mod.tabLabel}
                </button>
              );
            })}
          </div>

          {/* Active Module Detailed View */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            <div className="lg:col-span-7 min-w-0 space-y-5 sm:space-y-6">
              <div>
                <div className="text-xs font-mono font-semibold text-emerald-700">
                  Модуль {activeModule.index} · {activeModule.tabLabel}
                </div>
                <h3 className="text-lg sm:text-2xl font-bold text-[#111827] mt-1.5 leading-snug">
                  {activeModule.title}
                </h3>
                <p className="text-sm sm:text-base text-stone-600 mt-2.5 sm:mt-3 leading-relaxed">
                  {activeModule.summary}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 sm:gap-y-5 pt-1 sm:pt-2">
                {activeModule.mechanics.map((item) => (
                  <div key={item.heading} className="pt-3 border-t border-stone-200 min-w-0">
                    <h4 className="text-sm font-bold text-[#111827]">{item.heading}</h4>
                    <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Structured Live Data Preview Card */}
            <div className="lg:col-span-5 min-w-0 bg-[#faf9f6] border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-stone-200 bg-white flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#111827] break-words">
                    {activeModule.previewTitle}
                  </div>
                  <div className="text-xs text-stone-500 mt-0.5 break-words">
                    {activeModule.previewSubtitle}
                  </div>
                </div>
                <span className="text-stone-400 shrink-0">
                  {activeModule.id === 'catalog' && <Package className="w-5 h-5" />}
                  {activeModule.id === 'orders' && <ClipboardList className="w-5 h-5" />}
                  {activeModule.id === 'finance' && <BarChart3 className="w-5 h-5" />}
                  {activeModule.id === 'clients_calendar' && <Calendar className="w-5 h-5" />}
                  {activeModule.id === 'docs_telegram' && <Printer className="w-5 h-5" />}
                </span>
              </div>

              <div className="divide-y divide-stone-200/80 px-4 sm:px-5">
                {activeModule.previewRows.map((row) => (
                  <div
                    key={row.col1}
                    className="py-3 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111827] break-words">
                        {row.col1}
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5 font-mono tabular-nums break-words">
                        {row.col2}
                      </div>
                    </div>
                    <div
                      className={`text-xs font-mono font-semibold tabular-nums sm:whitespace-nowrap shrink-0 ${
                        row.accent === 'emerald'
                          ? 'text-emerald-700'
                          : row.accent === 'amber'
                            ? 'text-amber-700'
                            : row.accent === 'rose'
                              ? 'text-rose-700'
                              : 'text-stone-700'
                      }`}
                    >
                      {row.col3}
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-4 sm:px-5 py-3 bg-stone-100/80 border-t border-stone-200 text-[11px] text-stone-600 leading-relaxed">
                {activeModule.previewFooter}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Audience Section */}
      <section id="audience" className="py-12 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-8 sm:mb-12">
            <div className="text-xs font-semibold text-emerald-800 mb-1.5 sm:mb-2">
              Кому подходит BisFlow
            </div>
            <h2 className="text-xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#111827] [text-wrap:balance] leading-tight">
              Проверенные сценарии для четырёх типов малого бизнеса
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            <div className="rounded-xl overflow-hidden border border-stone-200 bg-white flex flex-col min-w-0">
              <div className="aspect-[16/9] bg-stone-100 overflow-hidden">
                {!retailImgFailed ? (
                  <img
                    src={audienceRetailImg}
                    alt="Интернет-магазины и шоурумы"
                    referrerPolicy="no-referrer"
                    onError={() => setRetailImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-stone-400">
                    <Package className="w-8 h-8" />
                  </div>
                )}
              </div>
              <div className="p-5 sm:p-6 flex-1 space-y-2">
                <div className="text-xs font-medium text-emerald-700">Розница и онлайн-продажи</div>
                <h3 className="text-base sm:text-lg font-bold text-[#111827] leading-snug">
                  Интернет-магазины, шоурумы и локальные бренды
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  Объединяет заявки с сайта, Авито, маркетплейсов и мессенджеров. Считает реальную
                  прибыль после вычета комиссий площадок, доставки и упаковки.
                </p>
              </div>
            </div>

            <div className="rounded-xl overflow-hidden border border-stone-200 bg-white flex flex-col min-w-0">
              <div className="aspect-[16/9] bg-stone-100 overflow-hidden">
                {!workshopImgFailed ? (
                  <img
                    src={audienceWorkshopImg}
                    alt="Мастерские и малые производства"
                    referrerPolicy="no-referrer"
                    onError={() => setWorkshopImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-stone-400">
                    <Building2 className="w-8 h-8" />
                  </div>
                )}
              </div>
              <div className="p-5 sm:p-6 flex-1 space-y-2">
                <div className="text-xs font-medium text-emerald-700">Производство под заказ</div>
                <h3 className="text-base sm:text-lg font-bold text-[#111827] leading-snug">
                  Мастерские, ателье, мебельные и декор-студии
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  Контроль сроков сдачи по календарю, учёт предоплаты 50% и остатка, индивидуальные
                  позиции и сборочные листы для мастеров без лишней бухгалтерии.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-2 min-w-0">
              <div className="text-xs font-medium text-stone-500">Выездной сервис и студии</div>
              <h3 className="text-base sm:text-lg font-bold text-[#111827] leading-snug">
                Сервисные центры, ремонт, монтаж и специалисты
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                Прайс услуг с почасовой или фиксированной оплатой, расходные материалы в той же
                заявке, расписание выездов и печать сметы для согласования с заказчиком.
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-2 min-w-0">
              <div className="text-xs font-medium text-stone-500">B2B и дистрибуция</div>
              <h3 className="text-base sm:text-lg font-bold text-[#111827] leading-snug">
                Мелкооптовые поставщики и торговые компании
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                Импорт оптовых прайсов из Excel, статусы выставленных счетов и безналичных оплат,
                контроль дебиторской задолженности и быстрая работа с постоянными юрлицами.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing / Tariffs Section */}
      <section id="pricing" className="py-12 sm:py-24 bg-white border-t border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 sm:gap-6 mb-8 sm:mb-12">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold text-emerald-800 mb-1.5 sm:mb-2">
                Тарифы BisFlow
              </div>
              <h2 className="text-xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#111827] [text-wrap:balance] leading-tight">
                Прозрачные тарифы под масштаб вашей компании
              </h2>
              <p className="text-sm sm:text-base text-stone-600 mt-2.5 sm:mt-3 leading-relaxed">
                Тарифы отличаются лимитами каталога (50, 150 или безлимит), заказов в месяц (10,
                50 или безлимит), числом сотрудников (1, 10 или 20) и доступом к Telegram и
                интеграциям. Сменить тариф можно в любой момент.
              </p>
            </div>

            {/* Billing Cycle Switcher (inside pricing section, never top bar) */}
            <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg self-start shrink-0">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-stone-600 hover:text-[#111827]'
                }`}
              >
                Помесячно
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  billingCycle === 'yearly'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-stone-600 hover:text-[#111827]'
                }`}
              >
                На год (−20%)
              </button>
            </div>
          </div>

          {/* 3 Plan Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
            {PLATFORM_PLANS.map((plan) => {
              const displayPrice =
                billingCycle === 'yearly' ? plan.yearlyMonthlyPrice : plan.monthlyPrice;
              const isHighlighted = Boolean(plan.highlighted);

              return (
                <div
                  key={plan.id}
                  className={`rounded-xl border p-5 sm:p-7 flex flex-col justify-between min-w-0 ${
                    isHighlighted
                      ? 'border-emerald-700 bg-[#faf9f6]'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-lg sm:text-xl font-bold text-[#111827]">{plan.name}</h3>
                      {isHighlighted && (
                        <span className="text-xs font-semibold text-emerald-700">
                          Популярный выбор
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 mt-1 leading-relaxed">{plan.audience}</p>

                    <div className="mt-5 sm:mt-6 pb-5 sm:pb-6 border-b border-stone-200">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl sm:text-4xl font-bold tracking-tight text-[#111827] font-mono tabular-nums">
                          {displayPrice === 0 ? '0 ₽' : formatRub(displayPrice)}
                        </span>
                        <span className="text-xs text-stone-500">/ мес</span>
                      </div>
                      <div className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                        {displayPrice === 0
                          ? 'Бесплатно навсегда без ограничений по времени'
                          : billingCycle === 'yearly'
                            ? `Оплата за год ${formatRub(displayPrice * 12)} · экономия 20%`
                            : 'Помесячная оплата · 14 дней бесплатно при старте'}
                      </div>
                    </div>

                    <ul className="mt-5 sm:mt-6 space-y-2.5 sm:space-y-3 text-xs text-stone-700">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 sm:mt-8 pt-3 sm:pt-4">
                    <button
                      type="button"
                      onClick={() =>
                        currentUser ? onOpenWorkspace() : onOpenAuth('register', plan.id)
                      }
                      className={`w-full py-2.5 px-4 rounded-md text-xs font-semibold transition-colors text-center ${
                        isHighlighted
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-[#111827] text-white hover:bg-stone-800'
                      }`}
                    >
                      {currentUser
                        ? 'Открыть кабинет'
                        : plan.monthlyPrice === 0
                          ? 'Начать бесплатно'
                          : `Попробовать «${plan.name}» 14 дней`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Concrete Limits Comparison Matrix — Desktop Table + Mobile Stacked Cards (Zero Horizontal Scroll) */}
          <div className="mt-10 sm:mt-12 border border-stone-200 rounded-xl overflow-hidden bg-white">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-stone-200 bg-[#faf9f6]">
              <h3 className="text-sm font-bold text-[#111827]">Сравнение лимитов и модулей</h3>
            </div>

            {/* Mobile Stacked View (< md) */}
            <div className="md:hidden divide-y divide-stone-100">
              {COMPARISON_ROWS.map((row) => (
                <div key={row.label} className="p-4 space-y-2.5">
                  <div className="text-xs font-bold text-[#111827]">{row.label}</div>
                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-stone-500">Старт</span>
                      <span className="font-mono tabular-nums text-stone-700 text-right">
                        {row.start}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-800">Бизнес</span>
                      <span className="font-mono tabular-nums font-semibold text-[#111827] text-right">
                        {row.business}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-stone-500">Профи</span>
                      <span className="font-mono tabular-nums text-stone-700 text-right">
                        {row.pro}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 font-semibold">
                    <th className="py-3 px-5">Параметр</th>
                    <th className="py-3 px-4">Старт</th>
                    <th className="py-3 px-4 text-emerald-800">Бизнес</th>
                    <th className="py-3 px-4">Профи</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label} className="hover:bg-stone-50/70">
                      <td className="py-3 px-5 font-medium text-stone-800">{row.label}</td>
                      <td className="py-3 px-4 text-stone-600 font-mono tabular-nums">
                        {row.start}
                      </td>
                      <td className="py-3 px-4 text-stone-900 font-semibold font-mono tabular-nums">
                        {row.business}
                      </td>
                      <td className="py-3 px-4 text-stone-700 font-mono tabular-nums">{row.pro}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Demo & Platform Access Section */}
      <section id="demo" className="py-12 sm:py-20 bg-[#111827] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
            <div className="lg:col-span-7 space-y-2.5 sm:space-y-3 min-w-0">
              <div className="text-xs font-semibold text-emerald-400">
                Быстрая проверка без настройки
              </div>
              <h2 className="text-xl sm:text-3xl font-bold tracking-tight [text-wrap:balance] leading-tight">
                Посмотрите BisFlow в действии на готовой тестовой компании
              </h2>
              <p className="text-xs sm:text-sm text-stone-300 leading-relaxed max-w-2xl">
                Внутри уже настроена компания «НордКрафт» с каталогом из 8 товаров и услуг,
                действующими заказами, календарём, клиентской базой и книгой расходов. Или
                зарегистрируйте собственный логин и создайте компанию с нуля за одну минуту.
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-2.5 sm:gap-3 lg:justify-end">
              <button
                type="button"
                onClick={() => (currentUser ? onOpenWorkspace() : onOpenAuth('login'))}
                className="w-full sm:w-auto px-5 py-3 rounded-md bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 transition-colors inline-flex items-center justify-center gap-2 text-center"
              >
                <span>{currentUser ? 'Вернуться в кабинет' : 'Войти по логину и паролю'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              {!currentUser && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'business')}
                  className="w-full sm:w-auto px-5 py-3 rounded-md border border-white/20 text-white text-sm font-semibold hover:bg-white/10 transition-colors inline-flex items-center justify-center gap-2 text-center"
                >
                  <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Создать свой аккаунт</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-[#faf9f6] border-t border-stone-200 py-7 sm:py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-center sm:text-left">
            <span className="w-6 h-6 rounded bg-[#111827] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              BF
            </span>
            <span className="font-semibold text-[#111827]">BisFlow</span>
            <span>· Платформа учёта для малого бизнеса</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5">
            <a href="#features" className="hover:text-[#111827]">
              Возможности
            </a>
            <a href="#audience" className="hover:text-[#111827]">
              Для кого
            </a>
            <a href="#pricing" className="hover:text-[#111827]">
              Тарифы
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
