"use client";

import { Layout } from "@/app/components/Layout";
import { BookOpen, Filter, Layers, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "../lib/supabase";
import { useTaxonomyStore } from "../store/useTaxonomyStore";

// Type correspondant à votre table DB
interface Flashcard {
  id: string;
  chapter: string;
  question: string;
  answer: string;
  created_at: string;
}

export default function FlashcardsPage() {
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [loading, setLoading] = useState(true);

  // État pour le filtre (par défaut "all" pour tout voir)
  const chapters = useTaxonomyStore((state) => state.chapters);

  const [selectedChapter, setSelectedChapter] = useState<string>("all");

  // Chargement initial
  useEffect(() => {
    fetchFlashcards();
  }, []);

  const fetchFlashcards = async () => {
    try {
      const { data, error } = await supabase
        .from("flashcards")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setFlashcards(data || []);
    } catch (error) {
      console.error("Erreur chargement:", error);
      toast.error("Impossible de charger les cartes.");
    } finally {
      setLoading(false);
    }
  };

  // Logique de filtrage dynamique
  const filteredFlashcards = useMemo(() => {
    let filtered = flashcards;
    if (selectedChapter !== "all") {
      filtered = flashcards.filter((card) => card.chapter === selectedChapter);
    }
    return filtered.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [flashcards, selectedChapter]);

  return (
    <Layout>
      <div className="flex-1 px-4 md:px-8 pb-8 overflow-y-auto bg-slate-900">
        <div className="max-w-6xl mx-auto pt-8 space-y-8 animate-in fade-in duration-500">
          {/* EN-TÊTE & FILTRE */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div>
              <h1 className="text-3xl font-bold text-white flex items-center gap-3">
                <Layers className="text-indigo-500" />
                Flashcards
              </h1>
              <p className="text-slate-400 mt-1">
                {filteredFlashcards.length} cartes disponibles pour réviser
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* SÉLECTEUR / FILTRE PAR CHAPITRE */}
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Filter className="w-4 h-4" />
                </div>
                <select
                  value={selectedChapter}
                  onChange={(e) => setSelectedChapter(e.target.value)}
                  className="pl-10 pr-10 py-3 bg-slate-950 border border-slate-700 text-slate-200 font-medium rounded-xl hover:border-indigo-500/50 focus:border-indigo-500 transition-all appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/20 min-w-[240px]"
                >
                  <option value="all">Tous les chapitres</option>
                  <option disabled>──────────</option>
                  {chapters.map((chap) => (
                    <option key={chap} value={chap}>
                      {chap}
                    </option>
                  ))}
                </select>
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-500">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M19 9l-7 7-7-7"
                    ></path>
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* LISTE DES CARTES */}
          {loading ? (
            <div className="flex justify-center items-center py-32">
              <Loader2 className="w-12 h-12 text-indigo-500 animate-spin" />
            </div>
          ) : filteredFlashcards.length === 0 ? (
            <div className="text-center py-20 bg-slate-900/30 rounded-3xl border-2 border-dashed border-slate-700">
              <BookOpen className="w-16 h-16 text-slate-600 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-slate-400">
                Aucune flashcard trouvée
              </h3>
              <p className="text-slate-500 mt-2">
                Essayez de changer de filtre.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredFlashcards.map((card) => (
                <div
                  key={card.id}
                  className="group bg-slate-900/60 backdrop-blur-sm p-6 rounded-2xl border border-slate-800 hover:border-indigo-500/50 shadow-lg hover:shadow-indigo-500/10 transition-all duration-300 flex flex-col relative overflow-hidden"
                >
                  {/* Effet de lueur au survol */}
                  <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 to-purple-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                  <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-indigo-500 to-purple-500 opacity-0 group-hover:opacity-100 transition-opacity" />

                  <div className="mb-4 relative z-10">
                    <span className="inline-block bg-slate-800 text-indigo-300 text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider border border-slate-700">
                      {card.chapter}
                    </span>
                  </div>

                  <div className="flex-1 space-y-4 relative z-10">
                    <div>
                      <h3 className="text-xs font-bold text-slate-500 uppercase mb-1">
                        Question
                      </h3>
                      <p className="font-bold text-white text-lg leading-relaxed">
                        {card.question}
                      </p>
                    </div>
                    <div className="w-full h-px bg-slate-800" />
                    <div>
                      <h3 className="text-xs font-bold text-emerald-500 uppercase mb-1">
                        Réponse
                      </h3>
                      <p className="text-slate-300 leading-relaxed">
                        {card.answer}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
