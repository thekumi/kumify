<template>
    <div class="pb-nav">
        <TopBar title="History" :back="true" />
        <div class="px-4 py-4 space-y-3">
            <RouterLink to="/journal/history/stats" class="flex items-center gap-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-5 hover:bg-stone-50 transition-colors">
            <div class="w-12 h-12 rounded-2xl bg-violet-100 flex items-center justify-center shrink-0">
                <i class="ph ph-chart-line text-2xl text-violet-600"></i>
            </div>
            <div class="flex-1">
                <p class="font-semibold text-stone-800">Statistics</p>
                <p class="text-sm text-stone-400 mt-0.5">Mood trends, activities and habits over time</p>
            </div>
            <i class="ph ph-caret-right text-stone-300"></i>
            </RouterLink>
            <RouterLink :to="`/journal/history/year/${reviewYear}`" class="flex items-center gap-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-5 hover:bg-stone-50 transition-colors">
            <div class="w-12 h-12 rounded-2xl bg-clay-100 flex items-center justify-center shrink-0">
                <i class="ph ph-receipt text-2xl text-clay-600"></i>
            </div>
            <div class="flex-1">
                <p class="font-semibold text-stone-800">Year in Review</p>
                <p class="text-sm text-stone-400 mt-0.5">Your {{ reviewYear }} as a story and shareable cards</p>
            </div>
            <i class="ph ph-caret-right text-stone-300"></i>
            </RouterLink>
            <RouterLink :to="`/journal/history/month/${lastMonth.year}/${lastMonth.month + 1}`" class="flex items-center gap-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-5 hover:bg-stone-50 transition-colors">
            <div class="w-12 h-12 rounded-2xl bg-sage-100 flex items-center justify-center shrink-0">
                <i class="ph ph-calendar-check text-2xl text-sage-600"></i>
            </div>
            <div class="flex-1">
                <p class="font-semibold text-stone-800">Month in Review</p>
                <p class="text-sm text-stone-400 mt-0.5">{{ lastMonth.label }}, wrapped up</p>
            </div>
            <i class="ph ph-caret-right text-stone-300"></i>
            </RouterLink>
            <RouterLink to="/journal/history/gallery" class="flex items-center gap-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-5 hover:bg-stone-50 transition-colors">
            <div class="w-12 h-12 rounded-2xl bg-rose-100 flex items-center justify-center shrink-0">
                <i class="ph ph-images text-2xl text-rose-600"></i>
            </div>
            <div class="flex-1">
                <p class="font-semibold text-stone-800">Media Gallery</p>
                <p class="text-sm text-stone-400 mt-0.5">All photos and files from your journal</p>
            </div>
            <i class="ph ph-caret-right text-stone-300"></i>
            </RouterLink>
            <RouterLink to="/journal/history/memories" class="flex items-center gap-4 bg-white rounded-2xl border border-stone-100 shadow-sm p-5 hover:bg-stone-50 transition-colors">
            <div class="w-12 h-12 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0">
                <i class="ph ph-shooting-star text-2xl text-amber-600"></i>
            </div>
            <div class="flex-1">
                <p class="font-semibold text-stone-800">Memories</p>
                <p class="text-sm text-stone-400 mt-0.5">On this day in the past</p>
            </div>
            <i class="ph ph-caret-right text-stone-300"></i>
            </RouterLink>
        </div>
        <BottomNav />
    </div>
</template>
<script setup>
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import { reviewYear as currentReviewYear } from '@/history/yearReview'

const reviewYear = currentReviewYear()

// The last finished month (this month only once it is nearly over)
const lastMonth = (() => {
  const now = new Date()
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate()
  const d = daysLeft <= 2 ? now : new Date(now.getFullYear(), now.getMonth() - 1, 1)
  return { year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleString(undefined, { month: 'long', year: 'numeric' }) }
})()
</script>
