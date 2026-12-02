-- 013_volume_double_precision.sql
-- Les volumes crypto (Yahoo v8/chart, Binance klines) sont fractionnaires ;
-- une colonne BIGINT fait échouer tout insert de bougie crypto
-- ("invalid input syntax for type bigint") et masque silencieusement les
-- fallbacks de données. Le volume passe en double precision.

ALTER TABLE market_data ALTER COLUMN volume TYPE double precision;
ALTER TABLE market_data ALTER COLUMN avg_volume TYPE double precision;
ALTER TABLE historical_data ALTER COLUMN volume TYPE double precision;