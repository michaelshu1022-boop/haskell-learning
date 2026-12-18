import type { Chapter, LearningStage } from '../../types/haskell';
import { ch01 } from './ch01';
import { ch02 } from './ch02';
import { ch03 } from './ch03';
import { ch04 } from './ch04';
import { ch05 } from './ch05';
import { ch06 } from './ch06';
import { ch07 } from './ch07';
import { ch08 } from './ch08';
import { ch09 } from './ch09';
import { ch10 } from './ch10';
import { ch11 } from './ch11';
import { ch12 } from './ch12';
import { ch13 } from './ch13';
import { ch14 } from './ch14';

export interface LearningStageMeta {
  id: LearningStage;
  label: string;
  range: string;
  description: string;
}

export const learningStages: LearningStageMeta[] = [
  {
    id: 'foundations',
    label: '第一阶段 · 纯函数基石',
    range: '第 01–02 章',
    description: '建立纯函数、引用透明与惰性求值心智，上手 GHCi、列表、区间、推导式与元组。',
  },
  {
    id: 'functions-types',
    label: '第二阶段 · 类型与函数构造',
    range: '第 03–07 章',
    description: '系统掌握类型签名与 Typeclass、模式匹配与守卫、递归思维、Fold 高阶抽象与标准模块。',
  },
  {
    id: 'abstractions',
    label: '第三阶段 · 类型抽象与代数结构',
    range: '第 08–11 章',
    description: '从自定义 ADT 与 IO 实战迈向 Functor、Applicative、newtype、Semigroup 与 Monoid 代数体系。',
  },
  {
    id: 'monads-structures',
    label: '第四阶段 · Monad 家族与不可变结构',
    range: '第 12–14 章',
    description: '深入 Maybe、List、Writer、Reader、State、Either Monad 与不可变数据结构 Zipper。',
  },
];

/**
 * Complete 14-chapter curriculum aligned with
 * "Learn You a Haskell for Great Good!" (《Haskell 趣学指南》)
 * and modern GHC 9.x (base 4.18–4.20+) Hackage signatures.
 */
export const chapters: Chapter[] = [
  ch01,
  ch02,
  ch03,
  ch04,
  ch05,
  ch06,
  ch07,
  ch08,
  ch09,
  ch10,
  ch11,
  ch12,
  ch13,
  ch14,
];

export function getChapterById(id: number): Chapter | undefined {
  return chapters.find((chapter) => chapter.id === id);
}

export {
  ch01,
  ch02,
  ch03,
  ch04,
  ch05,
  ch06,
  ch07,
  ch08,
  ch09,
  ch10,
  ch11,
  ch12,
  ch13,
  ch14,
};
