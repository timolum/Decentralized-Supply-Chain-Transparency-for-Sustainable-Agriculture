(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-FARM-ID u101)
(define-constant ERR-INVALID-PRODUCT-HASH u102)
(define-constant ERR-INVALID-NAME u103)
(define-constant ERR-INVALID-DESCRIPTION u104)
(define-constant ERR-PRODUCT-EXISTS u105)
(define-constant ERR-PRODUCT-NOT-FOUND u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-INVALID-CERTIFIER u108)
(define-constant ERR-INVALID-STATUS u109)
(define-constant ERR-INVALID-METADATA u110)

(define-data-var product-counter uint u0)
(define-data-var authority-contract (optional principal) none)

(define-map products
  { product-id: uint }
  { farm-id: uint, product-hash: (buff 32), name: (string-utf8 50), description: (string-utf8 200), created-at: uint, creator: principal, status: bool, certifier: (optional principal), metadata: (string-utf8 500) })

(define-map product-by-hash
  { product-hash: (buff 32) }
  { product-id: uint })

(define-read-only (get-product (product-id uint))
  (map-get? products { product-id: product-id }))

(define-read-only (get-product-by-hash (product-hash (buff 32)))
  (match (map-get? product-by-hash { product-hash: product-hash })
    entry (map-get? products { product-id: (get product-id entry) })
    none))

(define-read-only (get-product-count)
  (ok (var-get product-counter)))

(define-read-only (is-product-registered (product-hash (buff 32)))
  (is-some (map-get? product-by-hash { product-hash: product-hash })))

(define-private (validate-farm-id (farm-id uint))
  (if (> farm-id u0)
      (ok true)
      (err ERR-INVALID-FARM-ID)))

(define-private (validate-product-hash (hash (buff 32)))
  (if (> (len hash) u0)
      (ok true)
      (err ERR-INVALID-PRODUCT-HASH)))

(define-private (validate-name (name (string-utf8 50)))
  (if (and (> (len name) u0) (<= (len name) u50))
      (ok true)
      (err ERR-INVALID-NAME)))

(define-private (validate-description (desc (string-utf8 200)))
  (if (<= (len desc) u200)
      (ok true)
      (err ERR-INVALID-DESCRIPTION)))

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP)))

(define-private (validate-metadata (meta (string-utf8 500)))
  (if (<= (len meta) u500)
      (ok true)
      (err ERR-INVALID-METADATA)))

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED)))

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract-principal))
    (ok true)))

(define-public (register-product (farm-id uint) (product-hash (buff 32)) (name (string-utf8 50)) (description (string-utf8 200)) (metadata (string-utf8 500)))
  (let ((product-id (+ (var-get product-counter) u1)))
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-farm-id farm-id))
    (try! (validate-product-hash product-hash))
    (try! (validate-name name))
    (try! (validate-description description))
    (try! (validate-metadata metadata))
    (asserts! (is-none (map-get? product-by-hash { product-hash: product-hash })) (err ERR-PRODUCT-EXISTS))
    (map-set products { product-id: product-id }
      { farm-id: farm-id, product-hash: product-hash, name: name, description: description, created-at: block-height, creator: tx-sender, status: true, certifier: none, metadata: metadata })
    (map-set product-by-hash { product-hash: product-hash } { product-id: product-id })
    (var-set product-counter product-id)
    (print { event: "product-registered", id: product-id })
    (ok product-id)))

(define-public (update-product (product-id uint) (name (string-utf8 50)) (description (string-utf8 200)) (metadata (string-utf8 500)))
  (let ((product (map-get? products { product-id: product-id })))
    (match product
      p
        (begin
          (asserts! (is-eq (get creator p) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-name name))
          (try! (validate-description description))
          (try! (validate-metadata metadata))
          (map-set products { product-id: product-id }
            { farm-id: (get farm-id p), product-hash: (get product-hash p), name: name, description: description, created-at: (get created-at p), creator: (get creator p), status: (get status p), certifier: (get certifier p), metadata: metadata })
          (print { event: "product-updated", id: product-id })
          (ok true))
      (err ERR-PRODUCT-NOT-FOUND))))

(define-public (certify-product (product-id uint) (certifier principal))
  (let ((product (map-get? products { product-id: product-id })))
    (match product
      p
        (begin
          (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
          (try! (validate-principal certifier))
          (map-set products { product-id: product-id }
            { farm-id: (get farm-id p), product-hash: (get product-hash p), name: (get name p), description: (get description p), created-at: (get created-at p), creator: (get creator p), status: (get status p), certifier: (some certifier), metadata: (get metadata p) })
          (print { event: "product-certified", id: product-id, certifier: certifier })
          (ok true))
      (err ERR-PRODUCT-NOT-FOUND))))

(define-public (deactivate-product (product-id uint))
  (let ((product (map-get? products { product-id: product-id })))
    (match product
      p
        (begin
          (asserts! (is-eq (get creator p) tx-sender) (err ERR-NOT-AUTHORIZED))
          (map-set products { product-id: product-id }
            { farm-id: (get farm-id p), product-hash: (get product-hash p), name: (get name p), description: (get description p), created-at: (get created-at p), creator: (get creator p), status: false, certifier: (get certifier p), metadata: (get metadata p) })
          (print { event: "product-deactivated", id: product-id })
          (ok true))
      (err ERR-PRODUCT-NOT-FOUND))))