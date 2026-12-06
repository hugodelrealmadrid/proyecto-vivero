/* Elige el repositorio: vivero-db (Supabase) si hay claves en .env, o el modo de prueba local. */
import { createClient } from "@supabase/supabase-js";
import { createLocalRepo } from "./localRepo.js";
import { createSupabaseRepo } from "./supabaseRepo.js";

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;

export const repo = url && key ? createSupabaseRepo(createClient(url, key)) : createLocalRepo();
