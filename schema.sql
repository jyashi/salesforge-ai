-- SalesForge AI - TiDB Schema

-- Leads table: stores discovered companies
CREATE TABLE IF NOT EXISTS leads (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(255) NOT NULL,
  industry VARCHAR(128),
  website VARCHAR(512),
  location VARCHAR(255),
  description TEXT,
  contact_email VARCHAR(255),
  contact_name VARCHAR(255),
  score INT DEFAULT 0,
  status ENUM('discovered', 'researched', 'qualified', 'outreach_sent', 'interested', 'negotiation', 'closed_won', 'closed_lost') DEFAULT 'discovered',
  intel TEXT,
  outreach_draft TEXT,
  source VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Activity log: real-time feed of AI actions
CREATE TABLE IF NOT EXISTS activity_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  action_type ENUM('scrape', 'enrich', 'qualify', 'outreach', 'memory', 'search', 'pipeline', 'system') NOT NULL,
  message TEXT NOT NULL,
  lead_id INT,
  metadata JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
);

-- Industry insights: trending topics and keywords
CREATE TABLE IF NOT EXISTS insights (
  id INT AUTO_INCREMENT PRIMARY KEY,
  industry VARCHAR(128),
  keyword VARCHAR(255),
  summary TEXT,
  source_url VARCHAR(512),
  relevance_score INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Pipeline stats: aggregated view for dashboard
CREATE VIEW pipeline_stats AS
SELECT
  status,
  COUNT(*) as count,
  AVG(score) as avg_score
FROM leads
GROUP BY status;
