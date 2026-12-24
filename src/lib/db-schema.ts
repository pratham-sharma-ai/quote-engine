// SQLite DDL for the in-browser analyst database (sql.js). Sent to Claude as schema context.
export const DB_SCHEMA = `
CREATE TABLE kg_documents (
  doc_id TEXT PRIMARY KEY, title TEXT NOT NULL, doc_type TEXT NOT NULL, version TEXT,
  summary TEXT NOT NULL, excerpt TEXT NOT NULL
);
CREATE TABLE kg_definitions (
  def_id TEXT PRIMARY KEY, name TEXT NOT NULL, formula TEXT NOT NULL, description TEXT NOT NULL,
  source_doc_id TEXT REFERENCES kg_documents(doc_id)
);
CREATE TABLE kg_rules (
  rule_id TEXT PRIMARY KEY, category TEXT NOT NULL, summary TEXT NOT NULL, enforcement TEXT NOT NULL,
  source_doc_ids TEXT NOT NULL, threshold_json TEXT
);
CREATE TABLE skus (
  sku_id TEXT PRIMARY KEY, product_name TEXT NOT NULL, category TEXT NOT NULL, box_type TEXT NOT NULL,
  dimensions_mm TEXT NOT NULL, ply INTEGER NOT NULL, gsm_spec TEXT NOT NULL,
  required_bf INTEGER NOT NULL,         -- Q1 FY27 required burst factor
  q4_spec_bf INTEGER NOT NULL,          -- spec the Q4 FY26 baseline was priced on (18 on 016-020, 024)
  weight_kg REAL NOT NULL, quarterly_qty INTEGER NOT NULL,
  plant TEXT NOT NULL,                  -- 'Plant 1 (Howrah)' | 'Plant 2 (Howrah)'
  q4_baseline_inr REAL NOT NULL,        -- Q4 FY26 PO rate, INR per box
  est_qtr_spend_inr REAL NOT NULL,      -- q4_baseline_inr * quarterly_qty
  special_rule_id TEXT
);
CREATE TABLE vendors (
  vendor_id TEXT PRIMARY KEY, vendor_name TEXT NOT NULL, short_name TEXT NOT NULL, city TEXT NOT NULL,
  preferred_channel TEXT NOT NULL,      -- email | whatsapp | voice_whatsapp
  distance_km REAL, payment_days INTEGER, quality_score REAL,
  knockout_failed INTEGER DEFAULT 0,    -- 1 = failed a knockout question
  qualification_status TEXT NOT NULL,   -- PASS | CONDITIONAL | FAIL
  rebate_threshold_inr REAL DEFAULT 0, rebate_pct REAL DEFAULT 0,  -- rebate_pct as fraction (0.035)
  stereo_fee_per_sku_inr REAL DEFAULT 0, plant2_surcharge_inr REAL DEFAULT 0,
  freight_terms TEXT NOT NULL,          -- delivered | extra_beyond_40km | ex_works
  sample_file TEXT,
  q4_participation TEXT NOT NULL        -- QUOTED | NO_RESPONSE | NOT_INVITED_NO_EMAIL
);
CREATE TABLE vendor_totals (
  vendor_id TEXT PRIMARY KEY REFERENCES vendors(vendor_id),
  all_30_items_total_inr REAL NOT NULL, -- the "All 30 items" figure the buyer sees: skipped or weaker-board items are priced at the highest rival price
  first_look_total_inr REAL NOT NULL,   -- quoted prices only, in INR per box: before freight, fees, weaker board and skipped items
  items_quoted INTEGER NOT NULL,        -- items inside first_look_total_inr
  skipped_items INTEGER NOT NULL,       -- not quoted at all, priced at the highest rival price
  weaker_board_items INTEGER NOT NULL,  -- quoted on weaker board than asked, priced at the highest rival price
  price_rank INTEGER NOT NULL           -- 1 = lowest total among vendors that passed quality
);
CREATE TABLE questionnaire_items (
  q_id TEXT PRIMARY KEY, question TEXT NOT NULL, weight REAL NOT NULL, is_knockout INTEGER DEFAULT 0, kg_rule_ref TEXT
);
CREATE TABLE vendor_questionnaire_responses (
  vendor_id TEXT NOT NULL REFERENCES vendors(vendor_id), q_id TEXT NOT NULL REFERENCES questionnaire_items(q_id),
  answer TEXT NOT NULL, score REAL NOT NULL, passed_knockout INTEGER DEFAULT 1,
  status TEXT,                   -- met | partly | not_met | unsure
  evidence_note TEXT, source_file TEXT,
  PRIMARY KEY (vendor_id, q_id)
);
CREATE TABLE vendor_documents (
  vendor_id TEXT NOT NULL REFERENCES vendors(vendor_id), file TEXT NOT NULL, what_it_is TEXT, valid_until TEXT, concern TEXT
);
CREATE TABLE quote_lines (
  sku_id TEXT NOT NULL REFERENCES skus(sku_id), vendor_id TEXT NOT NULL REFERENCES vendors(vendor_id),
  is_quoted INTEGER DEFAULT 1,
  raw_quoted_value REAL,
  raw_uom TEXT,                  -- per_box | per_100_pcs | per_bundle_25 | per_kg | usd_per_1000 | same_as_q4 | missing
  raw_currency TEXT,             -- INR | USD
  extracted_bf INTEGER, extracted_ply INTEGER,
  base_inr_per_box REAL,         -- after unit/FX conversion, before fees and freight
  stereo_amortized_inr REAL DEFAULT 0,
  freight_inr_per_box REAL DEFAULT 0,       -- distance freight + plant surcharge
  effective_landed_inr REAL,                -- INR per box landed at plant gate, ex-GST, before conditional rebate
  quarterly_spend_inr REAL,                 -- effective_landed_inr * skus.quarterly_qty
  vs_q4_delta_inr REAL, vs_q4_delta_pct REAL,
  peer_median_inr REAL,                     -- median landed of other vendors on this SKU
  is_spec_upgrade INTEGER DEFAULT 0,        -- 1 when q4 baseline was BF-18 and Q1 requires BF-22
  confidence REAL,
  alternative_readings TEXT,                -- JSON array of other plausible readings (smudged digits)
  status TEXT NOT NULL,          -- AUTO_VERIFIED | PENDING_REVIEW | SPEC_DEVIATION | MISSING_LINE | HISTORICAL_FALLBACK | BUYER_APPROVED | BUYER_OVERRIDDEN | DISQUALIFIED
  flag_reason TEXT,              -- comma-separated flag codes
  source_file TEXT, source_location TEXT, source_excerpt TEXT,
  normalization_formula TEXT, kg_rules_applied TEXT,
  PRIMARY KEY (sku_id, vendor_id)
);
CREATE TABLE historical_events (
  event_id TEXT PRIMARY KEY, event_name TEXT NOT NULL, quarter TEXT NOT NULL, channels_used TEXT NOT NULL,
  invited_count INTEGER NOT NULL, quoted_count INTEGER NOT NULL, total_awarded_inr REAL NOT NULL
);
CREATE TABLE historical_event_vendors (
  event_id TEXT NOT NULL REFERENCES historical_events(event_id), vendor_id TEXT NOT NULL REFERENCES vendors(vendor_id),
  participation_status TEXT NOT NULL,  -- QUOTED | NO_RESPONSE | NOT_INVITED_NO_EMAIL
  channel_attempted TEXT NOT NULL, lines_quoted INTEGER DEFAULT 0, lines_won INTEGER DEFAULT 0,
  PRIMARY KEY (event_id, vendor_id)
);
CREATE TABLE historical_quotes (
  event_id TEXT NOT NULL REFERENCES historical_events(event_id), sku_id TEXT NOT NULL REFERENCES skus(sku_id),
  vendor_id TEXT NOT NULL REFERENCES vendors(vendor_id), landed_inr REAL NOT NULL, won_line INTEGER DEFAULT 0,
  PRIMARY KEY (event_id, sku_id, vendor_id)
);
CREATE TABLE buyer_approvals (
  approval_id TEXT PRIMARY KEY, sku_id TEXT NOT NULL, vendor_id TEXT NOT NULL,
  action TEXT NOT NULL,          -- APPROVE | OVERRIDE_RATE | UPDATE_FREIGHT | WAIVE_SPEC | DISQUALIFY
  new_value REAL, reason TEXT NOT NULL, actor TEXT, created_at TEXT NOT NULL
);
CREATE TABLE audit_log (
  event_id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, actor TEXT NOT NULL, entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL, action TEXT NOT NULL, details_json TEXT NOT NULL
);
CREATE TABLE vendor_terms (
  vendor_id TEXT PRIMARY KEY REFERENCES vendors(vendor_id),
  freight_basis TEXT,            -- delivered | extra_beyond_distance | ex_works | unclear (as read from the document)
  freight_note TEXT, plant2_surcharge_inr_per_box REAL, stereo_fee_per_sku_inr REAL,
  rebate_pct REAL,               -- percent, e.g. 3.5
  rebate_threshold_inr REAL, payment_days INTEGER, prompt_discount_pct REAL, validity TEXT,
  spec_notes TEXT, footnotes TEXT  -- JSON arrays
);
CREATE TABLE award_scenarios (
  scenario_key TEXT PRIMARY KEY,  -- q4_baseline | best_single_qualified | uncapped_l1_qualified | capped_55_l1_qualified
  label TEXT NOT NULL, gross_total_inr REAL, rebate_inr REAL, net_total_inr REAL,
  savings_vs_q4_inr REAL, savings_vs_q4_pct REAL, unreviewed_lines INTEGER, notes TEXT
);
CREATE TABLE award_allocations (
  scenario_key TEXT NOT NULL REFERENCES award_scenarios(scenario_key), sku_id TEXT NOT NULL, vendor_id TEXT NOT NULL,
  landed_inr REAL, spend_inr REAL, line_status TEXT,
  PRIMARY KEY (scenario_key, sku_id)
);
CREATE TABLE award_vendor_shares (
  scenario_key TEXT NOT NULL, vendor_id TEXT NOT NULL, spend_inr REAL, share_pct REAL,
  PRIMARY KEY (scenario_key, vendor_id)
);
`;
