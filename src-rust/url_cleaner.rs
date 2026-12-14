use url::Url;

const TRACKING_PARAMS: &[&str] = &[
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "utm_id",
    "fbclid",
    "gclid",
    "gclsrc",
    "dclid",
    "msclkid",
    "twclid",
    "igshid",
    "mc_cid",
    "mc_eid",
    "_ga",
    "_gl",
    "_hsenc",
    "_hsmi",
    "yclid",
    "sc_src",
    "sc_lid",
];

pub fn clean_url(raw_url: &str) -> (String, usize) {
    if raw_url.is_empty() {
        return (String::new(), 0);
    }

    let Ok(mut parsed) = Url::parse(raw_url) else {
        return (raw_url.to_string(), 0);
    };

    let mut removed = 0usize;
    let kept: Vec<(String, String)> = parsed
        .query_pairs()
        .filter_map(|(k, v)| {
            let lower = k.to_ascii_lowercase();
            if lower.starts_with("utm_") || TRACKING_PARAMS.contains(&lower.as_str()) {
                removed += 1;
                None
            } else {
                Some((k.into_owned(), v.into_owned()))
            }
        })
        .collect();

    if removed > 0 {
        if kept.is_empty() {
            parsed.set_query(None);
        } else {
            let mut pairs = parsed.query_pairs_mut();
            pairs.clear();
            for (k, v) in &kept {
                pairs.append_pair(k, v);
            }
        }
    }

    (parsed.to_string(), removed)
}
