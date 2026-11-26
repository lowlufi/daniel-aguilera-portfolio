import {
  Brain,
  GraduationCap,
  Leaf,
  Newspaper,
  Music,
  Headphones,
  AudioWaveform,
  Scissors,
  Code2,
  Cpu,
  Globe,
  Gauge,
  Clapperboard,
  type LucideIcon,
} from 'lucide-react';

export const SOCIAL = {
  github: 'https://github.com/lowlufi',
  linkedin: 'https://www.linkedin.com/in/danielaguileracampusano/',
  instagram: 'https://instagram.com/danieleduardo.md',
  email: 'danieleduardoaguilerac@gmail.com',
};

export type Project = {
  id: number;
  title: string;
  description: string;
  tags: string[];
  icon: LucideIcon;
  url: string;
  featured?: boolean;
  comingSoon?: boolean;
  /** Looping background (HyperFrames render, 640×480) shown behind the card on hover:
   *  `/videos/proyecto-<preview>.mp4` plus its `.webp` first frame. */
  preview?: string;
};

export const PROJECTS: Project[] = [
  {
    id: 1,
    title: 'Latise',
    preview: 'latise',
    description: '"Tu mente digital": plataforma con herramientas cognitivas y experiencia web minimalista.',
    tags: ['React', 'TypeScript', 'Tailwind'],
    icon: Brain,
    url: 'https://www.latise.cl',
    featured: true,
  },
  {
    id: 2,
    title: 'ConexEd',
    preview: 'conexed',
    description: 'Plataforma para digitalizar la gestión de prácticas profesionales en liceos técnico-profesionales de Chile.',
    tags: ['Web App', 'Educación', 'Tailwind'],
    icon: GraduationCap,
    url: 'https://conexed.cl',
    featured: true,
  },
  {
    id: 3,
    title: 'Saludenti',
    preview: 'saludenti',
    description: 'E-commerce de cosmética natural artesanal: productos orgánicos, cruelty-free y aromaterapia.',
    tags: ['E-commerce', 'Landing'],
    icon: Leaf,
    url: 'https://saludenti.cl',
    featured: true,
  },
  {
    id: 4,
    title: 'San Antonio News',
    preview: 'sanantonionews',
    description: 'Portal de todas las noticias de la zona en un solo lugar.',
    tags: ['Medios', 'CMS'],
    icon: Newspaper,
    url: 'https://sanantonionews.cl',
  },
  {
    id: 5,
    title: 'Donñelo',
    preview: 'donnelo',
    description: 'Otro Mundo Musical — proyecto y plataforma de identidad para artista.',
    tags: ['Música', 'Marca'],
    icon: Music,
    url: 'https://donnelo.cl',
  },
  {
    id: 6,
    title: 'JuanJeh Music',
    preview: 'juanjeh',
    description: 'Sitio web del músico JuanJeh — presencia digital y vitrina para su trabajo musical.',
    tags: ['Música', 'Sitio Web'],
    icon: Headphones,
    url: 'https://juanjehmusic.cl',
  },
  {
    id: 7,
    title: 'CRM Masterización',
    preview: 'crm',
    description: 'CRM para CRM Masterización Inc — gestión de clientes y proyectos para estudio de masterización musical.',
    tags: ['CRM', 'SaaS', 'Audio'],
    icon: AudioWaveform,
    url: 'https://crm-masterizacion.cl',
  },
  {
    id: 8,
    title: 'Barbería Digital',
    preview: 'barberia',
    description: 'Plataforma para agendar horas en barberías — gestión de reservas, calendario y catálogo de servicios.',
    tags: ['Reservas', 'Web App', 'Próximamente'],
    icon: Scissors,
    url: '#',
    comingSoon: true,
  },
];

export type SkillGroup = {
  title: string;
  icon: LucideIcon;
  items: string[];
  /** Ocupa las dos columnas de la grilla. */
  wide?: boolean;
};

export const SKILLS: SkillGroup[] = [
  {
    title: 'Frontend',
    icon: Code2,
    items: ['React', 'TypeScript', 'Tailwind', 'Motion', 'Vite'],
  },
  {
    title: 'Cloud & Backend',
    icon: Globe,
    items: ['Cloudflare Pages', 'AWS', 'Node.js', 'REST APIs'],
  },
  {
    title: 'Video & motion',
    icon: Clapperboard,
    items: ['HyperFrames', 'GSAP', 'FFmpeg', 'ElevenLabs (voz IA)', 'WebGL', 'Canvas 2D', 'Web Audio'],
    wide: true,
  },
  {
    title: 'IoT & Hardware',
    icon: Cpu,
    items: ['NFC', 'Arduino', 'Microcontroladores'],
  },
  {
    title: 'Performance',
    icon: Gauge,
    items: ['Web Vitals', 'SEO técnico', 'Accesibilidad'],
  },
];

/** Videos hechos con código: HTML + GSAP renderizado a MP4 con HyperFrames. */
export type Reel = {
  id: string;
  title: string;
  description: string;
  duration: string;
  /** Archivos en public/videos (720p, H.264, con faststart). */
  src: string;
  poster: string;
  tags: string[];
  link: { label: string; href: string; internal?: boolean };
};

export const REELS: Reel[] = [
  {
    id: 'escuadron-dui',
    title: 'Tráiler · Escuadrón Dui',
    description: 'Tráiler del juego de este sitio: jugadas reales capturadas a 60 fps, textos animados con GSAP y música chiptune original sintetizada en Python.',
    duration: '0:32',
    src: '/videos/hyperframes-escuadron-dui.mp4',
    poster: '/videos/hyperframes-escuadron-dui.webp',
    tags: ['HyperFrames', 'GSAP', 'FFmpeg', 'Python'],
    link: { label: 'Jugar', href: '/aviones', internal: true },
  },
  {
    id: 'latise',
    title: 'Promo · Latise',
    description: 'Promo de 15 s en horizontal y vertical para redes: el pizarrón real de la app animado cuadro a cuadro, con locución chilena generada con IA.',
    duration: '0:15',
    src: '/videos/hyperframes-latise.mp4',
    poster: '/videos/hyperframes-latise.webp',
    tags: ['HyperFrames', 'GSAP', 'ElevenLabs', 'FFmpeg'],
    link: { label: 'latise.cl', href: 'https://www.latise.cl' },
  },
];
