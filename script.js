let bookingForm;
let formResponse;
let warrantySection;
let adminSection;
let ownerPanelBody;
let warrantyPanelBody;
let menuToggle;
let navLinks;
let preloader;
const ownerPin = 'ronaksingh1122@@';
const lockAttemptKey = 'fixfast-panel-attempts';
const lockUntilKey = 'fixfast-panel-lock-until';
const lockDurationMs = 5 * 60 * 1000;
let wrongAttempts = Number(localStorage.getItem(lockAttemptKey) || 0);
let lockUntil = Number(localStorage.getItem(lockUntilKey) || 0);
let lockTimer = null;
let overlayCount = 0;
let activePanelSection = null;
let menuOverlay;

/* Firebase integration
 - Provide your Firebase project's config in `firebaseConfig` below.
 - If config is left empty, the app will fall back to localStorage behavior.
*/
const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

let firebaseEnabled = false;
let db = null;
let bookingsCache = [];
let reviewsCache = [];
let warrantiesCache = [];
let pageLoadHandled = false;

function initFirebaseIfAvailable() {
  try {
    if (typeof firebase !== 'undefined' && firebase && firebase.initializeApp && firebaseConfig && firebaseConfig.apiKey) {
      firebase.initializeApp(firebaseConfig);
      db = firebase.firestore();
      firebaseEnabled = true;
      setupRealtimeListeners();
      console.info('Firebase initialized. Firestore enabled.');
    } else {
      console.info('Firebase not configured - running in local mode.');
    }
  } catch (err) {
    console.warn('Firebase init failed, continuing in local mode.', err);
    firebaseEnabled = false;
  }
}

function setupRealtimeListeners() {
  if (!firebaseEnabled || !db) return;

  db.collection('bookings').orderBy('timestamp', 'desc').onSnapshot((snap) => {
    bookingsCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderAdminBookings();
  });

  db.collection('reviews').orderBy('date', 'desc').onSnapshot((snap) => {
    reviewsCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderReviews();
  });

  db.collection('warranty').orderBy('date', 'desc').onSnapshot((snap) => {
    warrantiesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    // If warranty panel is open, re-render
    if (!warrantyPanelBody) return;
    if (!warrantyPanelBody.innerHTML) return;
    // Re-render warranty panel if visible
    if (!warrantySection?.hidden) renderWarrantyPanel();
  });
}

function addBookingToFirestore(payload) {
  if (!firebaseEnabled || !db) return Promise.resolve(null);
  const data = {
    name: payload.name,
    phone: payload.phone,
    appliance: payload.appliance,
    brand: payload.brand || '',
    message: payload.description || payload.message || '',
    status: 'pending',
    timestamp: firebase.firestore.FieldValue.serverTimestamp()
  };
  return db.collection('bookings').add(data);
}

function addReviewToFirestore(payload) {
  if (!firebaseEnabled || !db) return Promise.resolve(null);
  const data = {
    name: payload.name,
    rating: Number(payload.rating),
    message: payload.message || payload.comment || '',
    date: firebase.firestore.FieldValue.serverTimestamp()
  };
  return db.collection('reviews').add(data);
}

function addWarrantyToFirestore(payload, createdBy = 'owner') {
  if (!firebaseEnabled || !db) return Promise.resolve(null);
  const data = {
    customerName: payload.customerName,
    phone: payload.phoneNumber,
    appliance: payload.applianceType,
    brand: payload.brand,
    issue: payload.issueDetails,
    warrantyDuration: payload.warrantyDuration,
    date: payload.warrantyDate,
    createdBy,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  return db.collection('warranty').add(data);
}

function updateBookingStatusInFirestore(id, status) {
  if (!firebaseEnabled || !db) return Promise.resolve(null);
  return db.collection('bookings').doc(id).update({ status });
}

function deleteWarrantyFromFirestore(id) {
  if (!firebaseEnabled || !db) return Promise.resolve(null);
  return db.collection('warranty').doc(id).delete();
}

function deleteReviewFromFirestore(id) {
  if (!firebaseEnabled || !db) return Promise.resolve(null);
  return db.collection('reviews').doc(id).delete();
}


function setBackdropState(active) {
  if (active) {
    overlayCount += 1;
  } else {
    overlayCount = Math.max(0, overlayCount - 1);
  }

  if (menuOverlay) {
    menuOverlay.classList.toggle('is-visible', overlayCount > 0);
  }
}

function animateGlassContent(container) {
  if (!container || !window.gsap) return;
  let target = container;
  if (container instanceof Element) {
    target = container;
  } else if (container && typeof container === 'object' && 'querySelector' in container) {
    target = container;
  }
  if (!target || !(target instanceof Element)) return;

  const card = target.matches('.warranty-card, .admin-card, .auth-card, .owner-dashboard-card')
    ? target
    : target.querySelector('.warranty-card, .admin-card, .auth-card, .owner-dashboard-card');

  if (!card) return;

  window.gsap.fromTo(
    card,
    { opacity: 0, y: -14, scale: 0.97, filter: 'blur(10px)' },
    { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 0.35, ease: 'power3.out' }
  );
}

function animatePanelReveal(section) {
  if (!section || !window.gsap) return;
  section.hidden = false;
  section.classList.add('is-panel-open');
  setBackdropState(true);
  requestAnimationFrame(() => {
    animateGlassContent(section);
  });
}

function animatePanelHide(section) {
  if (!section || !window.gsap) return;
  const card = section.querySelector('.warranty-card, .admin-card, .auth-card, .owner-dashboard-card');
  if (card) {
    window.gsap.to(card, {
      opacity: 0,
      y: -10,
      scale: 0.97,
      filter: 'blur(8px)',
      duration: 0.24,
      ease: 'power2.in',
      onComplete: () => {
        section.hidden = true;
        section.classList.remove('is-panel-open');
        setBackdropState(false);
        if (activePanelSection === section) {
          activePanelSection = null;
        }
      }
    });
  } else {
    section.hidden = true;
    section.classList.remove('is-panel-open');
    setBackdropState(false);
    if (activePanelSection === section) {
      activePanelSection = null;
    }
  }
}

function animateMenu(open) {
  if (!navLinks) return;
  if (!window.gsap) {
    navLinks.classList.toggle('is-open', open);
    if (!open) {
      navLinks.style.display = '';
    }
    return;
  }

  if (open) {
    navLinks.style.display = 'flex';
    navLinks.classList.add('is-open');
    requestAnimationFrame(() => {
      window.gsap.fromTo(
        navLinks,
        { opacity: 0, y: -8, scale: 0.97 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power3.out' }
      );
    });
  } else {
    window.gsap.to(navLinks, {
      opacity: 0,
      y: -8,
      scale: 0.97,
      duration: 0.22,
      ease: 'power2.in',
      onComplete: () => {
        navLinks.classList.remove('is-open');
        navLinks.style.display = '';
      }
    });
  }
}

function hidePreloader() {
  try {
    if (!preloader) return;
    if (preloader.classList.contains('is-hidden')) {
      // ensure it's eventually removed from layout
      preloader.style.display = 'none';
      try { document.body.style.overflow = ''; } catch (e) {}
      return;
    }

    // start fade-out
    preloader.classList.add('is-hidden');

    // remove from layout after transition completes
    const transitionMs = 700;
    window.setTimeout(() => {
      try {
        preloader.style.display = 'none';
        try { document.body.style.overflow = ''; } catch (e) {}
      } catch (e) {}
    }, transitionMs + 50);
  } catch (err) {
    try { if (preloader) preloader.style.display = 'none'; } catch (e) {}
    try { document.body.style.overflow = ''; } catch (e) {}
  }
}

// Force-hide helper used as backup to ensure preloader never blocks the app
function forceHidePreloader() {
  try {
    if (!preloader) return;
    preloader.classList.add('is-hidden');
    preloader.style.display = 'none';
    try { document.body.style.overflow = ''; } catch (e) {}
  } catch (e) {}
}

function setMessage(text, isError = false) {
  if (!formResponse) return;
  formResponse.textContent = text;
  formResponse.style.color = isError ? '#ff5f7a' : '#00c8ff';
}

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readStorage(key, fallback = []) {
  try {
    if (firebaseEnabled) {
      if (key === 'fixfast-bookings') return bookingsCache;
      if (key === 'fixfast-reviews') return reviewsCache;
      if (key === 'fixfast-warranty') return warrantiesCache;
    }
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : fallback;
  } catch (error) {
    return fallback;
  }
}

function writeStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function loadBookings() {
  return readStorage('fixfast-bookings', []);
}

function saveBookings(bookings) {
  if (firebaseEnabled) {
    // When firebase is enabled, bookings are saved directly via addBookingToFirestore
    // This function remains for backward compatibility
    writeStorage('fixfast-bookings', bookings);
    return;
  }
  writeStorage('fixfast-bookings', bookings);
}

function loadReviews() {
  return readStorage('fixfast-reviews', []);
}

function saveReviews(reviews) {
  if (firebaseEnabled) {
    writeStorage('fixfast-reviews', reviews);
    return;
  }
  writeStorage('fixfast-reviews', reviews);
}

function loadWarrantyRecords() {
  return readStorage('fixfast-warranty', []);
}

function saveWarrantyRecords(records) {
  if (firebaseEnabled) {
    writeStorage('fixfast-warranty', records);
    return;
  }
  writeStorage('fixfast-warranty', records);
}

function renderAdminBookings() {
  const bookings = loadBookings();
  // Render bookings list inside owner panel if visible
  const container = document.getElementById('ownerPanelBody');
  if (!container) return bookings;
  // Simple bookings view when owner unlocked
  if (!sessionStorage.getItem('isOwner')) return bookings;
  let listHtml = '';
  if (bookings.length) {
    listHtml = bookings
      .map((b) => `
      <div class="service-card admin-booking" style="margin-bottom:0.8rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h4>${escapeHTML(b.name || b.name)}</h4>
            <p>${escapeHTML(b.message || '')}</p>
            <small>${escapeHTML(b.phone || '')} • ${escapeHTML(b.appliance || '')}</small>
          </div>
          <div style="text-align:right">
            <select data-booking-id="${b.id}" class="booking-status-select">
              <option value="pending" ${b.status === 'pending' ? 'selected' : ''}>Pending</option>
              <option value="completed" ${b.status === 'completed' ? 'selected' : ''}>Completed</option>
            </select>
          </div>
        </div>
      </div>
    `)
      .join('');
  } else {
    listHtml = '<p>No bookings yet.</p>';
  }
  container.querySelectorAll('.owner-dashboard-card').forEach((n) => n.remove());
  const wrapper = document.createElement('div');
  wrapper.className = 'owner-dashboard-card owner-profile-card';
  wrapper.innerHTML = `
    <div class="owner-dashboard-head"><p class="eyebrow">Bookings</p><h3>Recent Requests</h3></div>
    <div class="owner-dashboard-list">${listHtml}</div>
  `;
  container.appendChild(wrapper);

  // Attach status change handlers
  wrapper.querySelectorAll('.booking-status-select').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      const id = sel.getAttribute('data-booking-id');
      const status = sel.value;
      if (firebaseEnabled) updateBookingStatusInFirestore(id, status).catch((err) => console.error(err));
    });
  });

  return bookings;
}

function renderReviews() {
  const reviews = loadReviews();
  const reviewSection = document.querySelector('.reviews .review-card');
  if (!reviewSection) return;

  const reviewList = document.getElementById('reviewList');
  const reviewFormHolder = document.getElementById('reviewFormHolder');

  if (!reviewList || !reviewFormHolder) {
    const wrapper = document.createElement('div');
    wrapper.className = 'review-list-wrapper';
    wrapper.innerHTML = `
      <form class="booking-form" id="reviewForm" style="margin-top: 1.2rem;">
        <label>
          Name
          <input type="text" name="reviewName" placeholder="Your name" required />
        </label>
        <label>
          Rating
          <select name="reviewRating" required>
            <option value="5">5 - Excellent</option>
            <option value="4">4 - Very Good</option>
            <option value="3">3 - Good</option>
            <option value="2">2 - Fair</option>
            <option value="1">1 - Poor</option>
          </select>
        </label>
        <label>
          Comment
          <textarea name="reviewComment" rows="3" placeholder="Share your experience" required></textarea>
        </label>
        <button class="btn btn-primary" type="submit">Submit Review</button>
        <p class="form-response" id="reviewResponse" aria-live="polite"></p>
      </form>
      <div id="reviewList" style="margin-top: 1.2rem;"></div>
    `;
    reviewSection.insertAdjacentElement('afterend', wrapper);
    attachReviewForm();
  }

  const list = document.getElementById('reviewList');
  if (!list) return;

  if (!reviews || !reviews.length) {
    list.innerHTML = '<p>No public reviews yet. Submit the form above to share a real experience.</p>';
    return;
  }

  list.innerHTML = reviews
    .map((review) => {
      const ratingLabel = getRatingBadgeLabel(review.rating);
      const ratingClass = getRatingBadgeClass(review.rating);
      return `
        <div class="service-card" style="margin-top: 0.8rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:1rem; flex-wrap:wrap;">
            <h3>${escapeHTML(review.name)}</h3>
            <span class="review-badge ${ratingClass}">${ratingLabel}</span>
          </div>
          <p>${escapeHTML(review.comment)}</p>
          <p><small>${escapeHTML(review.createdAt || (review.date && new Date(review.date.seconds * 1000).toLocaleString()) || '')}</small></p>
        </div>
      `;
    })
    .join('');
}

function getRatingBadgeLabel(rating) {
  const value = Number(rating);
  if (value >= 5) return 'Amazing';
  if (value === 4) return 'Excellent';
  if (value === 3) return 'Very Good';
  if (value === 2) return 'Good';
  return 'Fair';
}

function getRatingBadgeClass(rating) {
  const value = Number(rating);
  if (value >= 5) return 'review-badge-gold';
  if (value === 4) return 'review-badge-green';
  if (value === 3) return 'review-badge-blue';
  if (value === 2) return 'review-badge-gray';
  return 'review-badge-gray';
}

function attachReviewForm() {
  const reviewForm = document.getElementById('reviewForm');
  const reviewResponse = document.getElementById('reviewResponse');
  if (!reviewForm || !reviewResponse) return;

  reviewForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(reviewForm);
    const payload = Object.fromEntries(formData.entries());

    if (!payload.reviewName || !payload.reviewRating || !payload.reviewComment) {
      reviewResponse.textContent = 'Please complete all review fields.';
      reviewResponse.style.color = '#ff5f7a';
      return;
    }

    if (firebaseEnabled) {
      addReviewToFirestore({ name: payload.reviewName.trim(), rating: payload.reviewRating, message: payload.reviewComment.trim() })
        .then(() => {
          reviewForm.reset();
          reviewResponse.textContent = 'Thank you for sharing a real review.';
          reviewResponse.style.color = '#00c8ff';
        })
        .catch((err) => {
          console.error(err);
          reviewResponse.textContent = 'Failed to submit review. Try again later.';
          reviewResponse.style.color = '#ff5f7a';
        });
      return;
    }

    const reviews = loadReviews();
    reviews.unshift({
      id: `review-${Date.now()}`,
      name: payload.reviewName.trim(),
      rating: payload.reviewRating,
      comment: payload.reviewComment.trim(),
      createdAt: new Date().toLocaleString()
    });
    saveReviews(reviews);
    renderReviews();
    reviewForm.reset();
    reviewResponse.textContent = 'Thank you for sharing a real review.';
    reviewResponse.style.color = '#00c8ff';
  });
}

function saveLockState() {
  localStorage.setItem(lockAttemptKey, String(wrongAttempts));
  localStorage.setItem(lockUntilKey, String(lockUntil));
}

function clearLockState() {
  wrongAttempts = 0;
  lockUntil = 0;
  localStorage.removeItem(lockAttemptKey);
  localStorage.removeItem(lockUntilKey);
}

function isLocked() {
  return Date.now() < lockUntil;
}

function getRemainingLockSeconds() {
  return Math.max(0, Math.ceil((lockUntil - Date.now()) / 1000));
}

function renderOwnerPanel() {
  if (!ownerPanelBody) return;
  ownerPanelBody.innerHTML = `
    <div class="owner-dashboard-card owner-profile-card">
      <div class="owner-dashboard-head">
        <p class="eyebrow">Private Profile</p>
        <h3>Ronak Singh</h3>
      </div>
      <div class="owner-dashboard-grid">
        <div>
          <span>Name</span>
          <strong>Ronak Singh</strong>
        </div>
        <div>
          <span>Phone Numbers</span>
          <strong>9289748694, 9217247745</strong>
        </div>
        <div>
          <span>Experience</span>
          <strong>2 Years</strong>
        </div>
        <div>
          <span>Business</span>
          <strong>FixFast Home Appliance Service</strong>
        </div>
      </div>
    </div>
  `;
  animateGlassContent(ownerPanelBody);
}

function renderWarrantyPanel() {
  if (!warrantyPanelBody) return;
  const records = loadWarrantyRecords();
  warrantyPanelBody.innerHTML = `
    <div class="owner-dashboard-card owner-profile-card warranty-owner-card">
      <div class="owner-dashboard-head">
        <p class="eyebrow">Owner Controlled</p>
        <h3>Warranty Records</h3>
      </div>
      <div class="warranty-owner-shell">
        <div class="warranty-form-card">
          <h4>Add New Warranty</h4>
          <form class="booking-form warranty-form" id="warrantyAddForm">
            <label>
              Customer Name
              <input type="text" name="customerName" placeholder="Enter customer name" required />
            </label>
            <label>
              Phone Number
              <input type="tel" name="phoneNumber" placeholder="9876543210" required />
            </label>
            <label>
              Appliance Type
              <select name="applianceType" required>
                <option value="">Choose</option>
                <option>AC</option>
                <option>Washing Machine</option>
                <option>Refrigerator</option>
              </select>
            </label>
            <label>
              Brand
              <input type="text" name="brand" placeholder="Samsung / LG / Daikin" required />
            </label>
            <label>
              Issue / Repair Details
              <textarea name="issueDetails" rows="3" placeholder="Describe repair details" required></textarea>
            </label>
            <label>
              Warranty Duration
              <input type="text" name="warrantyDuration" placeholder="6 months / 1 year" required />
            </label>
            <label>
              Date
              <input type="date" name="warrantyDate" required />
            </label>
            <button class="btn btn-primary" type="submit">Add Warranty</button>
            <p class="form-response" id="warrantyFormResponse" aria-live="polite"></p>
          </form>
        </div>
        <div class="warranty-list-card">
          <div class="owner-dashboard-head">
            <h4>Saved Warranty Records</h4>
          </div>
          <div class="warranty-records-list">
            ${records.length ? records.map((record) => `
              <div class="warranty-record-card">
                <div class="warranty-record-head">
                  <h5>${escapeHTML(record.customerName)}</h5>
                  <span>${escapeHTML(record.warrantyDuration)}</span>
                </div>
                <p><strong>Phone:</strong> ${escapeHTML(record.phoneNumber)}</p>
                <p><strong>Appliance:</strong> ${escapeHTML(record.applianceType)}</p>
                <p><strong>Brand:</strong> ${escapeHTML(record.brand)}</p>
                <p><strong>Date:</strong> ${escapeHTML(record.date)}</p>
                <p>${escapeHTML(record.issueDetails)}</p>
              </div>
            `).join('') : '<p class="warranty-empty">No warranty records yet. Add the first one above.</p>'}
          </div>
        </div>
      </div>
    </div>
  `;
  attachWarrantyForm();
  animateGlassContent(warrantyPanelBody);
}

function attachWarrantyForm() {
  const warrantyForm = document.getElementById('warrantyAddForm');
  const response = document.getElementById('warrantyFormResponse');
  if (!warrantyForm || !response) return;

  warrantyForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(warrantyForm);
    const payload = Object.fromEntries(formData.entries());

    if (!payload.customerName || !payload.phoneNumber || !payload.applianceType || !payload.brand || !payload.issueDetails || !payload.warrantyDuration || !payload.warrantyDate) {
      response.textContent = 'Please complete every warranty field.';
      response.style.color = '#ff5f7a';
      return;
    }

    if (firebaseEnabled) {
      addWarrantyToFirestore(payload, 'owner')
        .then(() => {
          warrantyForm.reset();
          response.textContent = 'Warranty added successfully.';
          response.style.color = '#00c8ff';
          renderWarrantyPanel();
        })
        .catch((err) => {
          console.error(err);
          response.textContent = 'Failed to add warranty. Try again later.';
          response.style.color = '#ff5f7a';
        });
      return;
    }

    const records = loadWarrantyRecords();
    records.unshift({
      id: `warranty-${Date.now()}`,
      customerName: payload.customerName.trim(),
      phoneNumber: payload.phoneNumber.trim(),
      applianceType: payload.applianceType.trim(),
      brand: payload.brand.trim(),
      issueDetails: payload.issueDetails.trim(),
      warrantyDuration: payload.warrantyDuration.trim(),
      date: payload.warrantyDate.trim(),
      createdAt: new Date().toLocaleString()
    });
    saveWarrantyRecords(records);
    warrantyForm.reset();
    response.textContent = 'Warranty added successfully.';
    response.style.color = '#00c8ff';
    renderWarrantyPanel();
  });
}

function renderPasswordGate(type, message = '') {
  const targetBody = type === 'owner' ? ownerPanelBody : warrantyPanelBody;
  if (!targetBody) return;
  const title = type === 'owner' ? 'Owner Panel' : 'Warranty Panel';
  const note = type === 'owner'
    ? 'Private owner profile access'
    : 'Secure view-only warranty access';

  if (isLocked()) {
    targetBody.innerHTML = `
      <div class="auth-card">
        <p class="eyebrow">Protected Access</p>
        <h3>${title}</h3>
        <p>${note}</p>
        <p class="auth-status auth-lock">Too many attempts. Try again after 5 minutes.</p>
        <p class="auth-countdown" id="lockCountdown">00:00</p>
      </div>
    `;
    updateLockCountdown();
    if (lockTimer) clearInterval(lockTimer);
    lockTimer = window.setInterval(() => {
      updateLockCountdown();
      if (!isLocked()) {
        clearInterval(lockTimer);
        renderPasswordGate(type, 'Access restored. Please enter the password again.');
      }
    }, 1000);
    return;
  }

  targetBody.innerHTML = `
    <div class="auth-card">
      <p class="eyebrow">Protected Access</p>
      <h3>${title}</h3>
      <p>${note}</p>
      <form class="auth-form" id="${type}-auth-form">
        <input class="auth-input" type="password" name="panelPassword" placeholder="Enter password" autocomplete="off" />
        <div class="auth-actions">
          <button class="btn btn-primary" type="submit">Unlock</button>
        </div>
        <p class="auth-status">${message || 'Enter the password to continue.'}</p>
      </form>
    </div>
  `;

  animateGlassContent(targetBody);

  const form = document.getElementById(`${type}-auth-form`);
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const password = String(formData.get('panelPassword') || '').trim();
    handleProtectedPanelSubmit(type, password);
  });
}

function updateLockCountdown() {
  const countdownEl = document.getElementById('lockCountdown');
  if (!countdownEl) return;
  const remaining = getRemainingLockSeconds();
  const minutes = String(Math.floor(remaining / 60)).padStart(2, '0');
  const seconds = String(remaining % 60).padStart(2, '0');
  countdownEl.textContent = `${minutes}:${seconds}`;
}

function handleProtectedPanelSubmit(type, password) {
  if (isLocked()) {
    renderPasswordGate(type, 'Too many attempts. Try again after 5 minutes.');
    return;
  }

  if (password === ownerPin) {
    clearLockState();
    if (type === 'owner') {
      renderOwnerPanel();
    } else {
      renderWarrantyPanel();
    }
    return;
  }

  wrongAttempts += 1;
  saveLockState();

  if (wrongAttempts >= 3) {
    lockUntil = Date.now() + lockDurationMs;
    saveLockState();
    renderPasswordGate(type, 'Too many attempts. Try again after 5 minutes.');
    return;
  }

  renderPasswordGate(type, `Incorrect password. ${3 - wrongAttempts} attempt${3 - wrongAttempts === 1 ? '' : 's'} remaining.`);
}

function handleProtectedPanelAccess(type) {
  const section = type === 'owner' ? adminSection : warrantySection;
  if (!section) return;

  if (activePanelSection && activePanelSection !== section) {
    animatePanelHide(activePanelSection);
  }

  activePanelSection = section;
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (type === 'owner') {
    renderPasswordGate('owner');
  } else {
    renderPasswordGate('warranty');
  }
  animatePanelReveal(section);
}

function handleBookingSubmit(event) {
  event.preventDefault();
  const formData = new FormData(bookingForm);
  const payload = Object.fromEntries(formData.entries());

  if (!payload.name || !payload.phone || !payload.appliance || !payload.description) {
    setMessage('Please complete every field before submitting.', true);
    return;
  }

  const bookingMessage = `Hello FixFast! I need help with ${payload.appliance}. Name: ${payload.name}. Phone: ${payload.phone}. Problem: ${payload.description}`;
  const whatsappUrl = `https://wa.me/919289748694?text=${encodeURIComponent(bookingMessage)}`;
  window.open(whatsappUrl, '_blank', 'noopener,noreferrer');

  if (firebaseEnabled) {
    addBookingToFirestore(payload)
      .then(() => {
        bookingForm.reset();
        setMessage('Booking request saved. Our team will contact you on WhatsApp shortly.');
      })
      .catch((err) => {
        console.error(err);
        setMessage('Failed to submit booking. Try again later.', true);
      });
  } else {
    const bookings = loadBookings();
    bookings.unshift({
      id: `booking-${Date.now()}`,
      ...payload,
      createdAt: new Date().toLocaleString()
    });
    saveBookings(bookings);
    renderAdminBookings();
    bookingForm.reset();
    setMessage('Booking request sent. Our team will contact you on WhatsApp shortly.');
  }
}

function openMobileMenu() {
  if (!navLinks) return;
  setBackdropState(true);
  navLinks.classList.add('is-open');
  navLinks.style.display = 'flex';
  navLinks.style.opacity = '1';
  navLinks.style.visibility = 'visible';
  navLinks.style.pointerEvents = 'auto';
  navLinks.style.transform = 'translateY(0) scale(1)';
  if (menuOverlay) {
    menuOverlay.classList.add('is-visible');
  }
  animateMenu(true);
  menuToggle?.classList.add('is-active');
  menuToggle?.setAttribute('aria-expanded', 'true');
}

function closeMobileMenu() {
  if (!navLinks) return;
  setBackdropState(false);
  navLinks.classList.remove('is-open');
  if (menuOverlay) {
    menuOverlay.classList.remove('is-visible');
  }
  navLinks.style.opacity = '0';
  navLinks.style.visibility = 'hidden';
  navLinks.style.pointerEvents = 'none';
  if (!window.gsap) {
    navLinks.style.transform = 'translateY(-10px) scale(0.96)';
  }
  window.setTimeout(() => {
    if (!navLinks.classList.contains('is-open')) {
      navLinks.style.display = 'none';
    }
  }, 320);
  animateMenu(false);
  menuToggle?.classList.remove('is-active');
  menuToggle?.setAttribute('aria-expanded', 'false');
}

function initApp() {
  try {
    bookingForm = document.getElementById('bookingForm');
    formResponse = document.getElementById('formResponse');
    warrantySection = document.getElementById('warrantySection');
    adminSection = document.getElementById('adminSection');
    ownerPanelBody = document.getElementById('ownerPanelBody');
    warrantyPanelBody = document.getElementById('warrantyPanelBody');
    menuToggle = document.querySelector('.menu-toggle');
    navLinks = document.querySelector('.nav-links');
    menuOverlay = document.getElementById('menuOverlay');
    preloader = document.getElementById('preloader');

    initFirebaseIfAvailable();
    renderReviews();

    if (menuToggle && navLinks) {
      menuToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const shouldOpen = !navLinks.classList.contains('is-open');
        if (shouldOpen) {
          openMobileMenu();
        } else {
          closeMobileMenu();
        }
      });
    }

    if (menuOverlay) {
      menuOverlay.addEventListener('click', () => {
        closeMobileMenu();
      });
    }

    document.addEventListener('click', (event) => {
      if (!navLinks || !navLinks.classList.contains('is-open')) return;
      if (navLinks.contains(event.target) || menuToggle?.contains(event.target)) return;
      closeMobileMenu();
    });

    if (bookingForm) {
      bookingForm.addEventListener('submit', handleBookingSubmit);
    }

    document.querySelectorAll('.nav-links a, .hero-actions a').forEach((link) => {
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href');
        if (href && href.startsWith('#')) {
          event.preventDefault();
          const target = document.querySelector(href);
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            history.replaceState(null, '', href);
          }
        }
        closeMobileMenu();
      });
    });

    document.querySelectorAll('button[data-action]').forEach((button) => {
      button.addEventListener('click', (event) => {
        const action = button.getAttribute('data-action');
        if (!action) return;
        event.preventDefault();
        if (action === 'admin') {
          handleProtectedPanelAccess('owner');
        } else if (action === 'warranty') {
          handleProtectedPanelAccess('warranty');
        }
        closeMobileMenu();
      });
    });

    window.setTimeout(() => {
      if (!pageLoadHandled) {
        hidePreloader();
        pageLoadHandled = true;
      }
    }, 1500);
  } catch (e) {
    console.error('initApp failed:', e);
  }
}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

function updateActiveLink() {
  const sections = Array.from(document.querySelectorAll('main section[id]'));
  const scrollPosition = window.scrollY + 120;
  let currentId = 'home';

  sections.forEach((section) => {
    if (scrollPosition >= section.offsetTop) {
      currentId = section.id;
    }
  });

  document.querySelectorAll('.nav-links a').forEach((link) => {
    const href = link.getAttribute('href');
    link.classList.toggle('active', href === `#${currentId}`);
  });
}

window.addEventListener('scroll', updateActiveLink, { passive: true });

window.addEventListener('load', () => {
  try {
    pageLoadHandled = true;
    // hide preloader with slight delay for smoothness (1-2s window)
    const delayMs = 1200; // within 1-2s as requested
    window.setTimeout(() => {
      try { hidePreloader(); } catch (e) { forceHidePreloader(); }
    }, delayMs);

    // backup force-hide after maximum 3 seconds total
    window.setTimeout(() => {
      try { forceHidePreloader(); } catch (e) {}
    }, 3000);

    window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'auto' }), 0);
  } catch (e) {
    forceHidePreloader();
  }
});

// Global error handler: ensure preloader gets removed if any uncaught error occurs
window.addEventListener('error', (ev) => {
  console.error('Uncaught error:', ev.error || ev.message);
  // force hide so the UI isn't blocked
  forceHidePreloader();
});

window.addEventListener('pageshow', hidePreloader);
window.addEventListener('resize', () => {
  if (window.ScrollTrigger) {
    window.ScrollTrigger.refresh();
  }
});

if (window.gsap && window.ScrollTrigger) {
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);

  const splitTextContent = (selector) => {
    const element = document.querySelector(selector);
    if (!element || element.dataset.wordSplit === 'true') return;
    const text = element.textContent.trim();
    if (!text) return;
    const words = text.split(/(\s+)/).filter(Boolean);
    element.innerHTML = words
      .map((word) => (word.trim() ? `<span class="hero-word">${escapeHTML(word)}</span>` : word))
      .join('');
    element.dataset.wordSplit = 'true';
  };

  splitTextContent('.hero-copy h1');
  splitTextContent('.hero-copy .hero-text');

  const heroCopy = document.querySelector('.hero-copy');
  const heroVisual = document.querySelector('.hero-visual');
  const heroSection = document.querySelector('.hero');
  const showcaseSection = document.querySelector('.showcase');
  const showcaseWrap = document.querySelector('.showcase-wrap');
  const acScene = document.querySelector('.ac-scene');
  const acUnit = document.querySelector('.ac-unit');
  const airflowSpans = document.querySelectorAll('.ac-airflow span');
  const showcaseItems = document.querySelectorAll('.showcase-item');
  const brandTrack = document.querySelector('.brand-track');
  const brandLists = document.querySelectorAll('.brand-list');
  const serviceCards = document.querySelectorAll('.services-grid .service-card');
  const bookingCard = document.querySelector('.booking-card');
  const reviewCard = document.querySelector('.review-card');
  const brandCards = document.querySelectorAll('.brand-category-card');
  const sections = document.querySelectorAll('main section');

  if (heroCopy && heroVisual && heroSection) {
    const heroWords = heroCopy.querySelectorAll('.hero-word');
    gsap.fromTo(
      [heroCopy, heroVisual],
      { y: 40, opacity: 0, filter: 'blur(18px)', scale: 0.98 },
      {
        y: 0,
        opacity: 1,
        filter: 'blur(0px)',
        scale: 1,
        duration: 1.15,
        ease: 'power3.out',
        delay: 0.1
      }
    );

    if (heroWords.length) {
      gsap.fromTo(
        heroWords,
        { y: 24, opacity: 0, filter: 'blur(10px)' },
        {
          y: 0,
          opacity: 1,
          filter: 'blur(0px)',
          duration: 0.7,
          stagger: 0.04,
          ease: 'power3.out',
          delay: 0.2
        }
      );
    }

    gsap.to(heroVisual, {
      yPercent: -10,
      scale: 1.03,
      scrollTrigger: {
        trigger: heroSection,
        start: 'top 70%',
        end: 'bottom 10%',
        scrub: true
      }
    });

    gsap.to('.hero-copy .hero-word', {
      y: -8,
      opacity: 0.95,
      scrollTrigger: {
        trigger: heroSection,
        start: 'top 70%',
        end: 'bottom 20%',
        scrub: true
      }
    });
  }

  gsap.utils.toArray('.reveal').forEach((element) => {
    gsap.fromTo(
      element,
      { y: 40, opacity: 0, filter: 'blur(18px)', scale: 0.98 },
      {
        y: 0,
        opacity: 1,
        filter: 'blur(0px)',
        scale: 1,
        duration: 0.95,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: element,
          start: 'top 85%',
          once: true
        }
      }
    );
  });

  sections.forEach((section) => {
    ScrollTrigger.create({
      trigger: section,
      start: 'top 70%',
      end: 'bottom 40%',
      once: false,
      onEnter: () => section.classList.add('is-active'),
      onEnterBack: () => section.classList.add('is-active'),
      onLeave: () => section.classList.remove('is-active'),
      onLeaveBack: () => section.classList.remove('is-active')
    });
  });

  if (showcaseSection && showcaseWrap && acScene && acUnit) {
    gsap.to(acUnit, {
      yPercent: -8,
      rotationX: 6,
      rotationY: -8,
      rotationZ: -2,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: showcaseSection,
        start: 'top 70%',
        end: 'bottom 20%',
        scrub: true
      }
    });

    gsap.to(acScene, {
      yPercent: -6,
      scale: 1.02,
      ease: 'power2.out',
      scrollTrigger: {
        trigger: showcaseSection,
        start: 'top 70%',
        end: 'bottom 20%',
        scrub: true
      }
    });

    gsap.to(showcaseItems, {
      yPercent: -10,
      xPercent: 6,
      rotation: 2,
      ease: 'power2.out',
      stagger: 0.06,
      scrollTrigger: {
        trigger: showcaseSection,
        start: 'top 70%',
        end: 'bottom 20%',
        scrub: true
      }
    });

    gsap.to(airflowSpans, {
      x: 8,
      y: -6,
      opacity: 0.95,
      duration: 0.9,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
      stagger: 0.08
    });

    gsap.fromTo(
      showcaseItems,
      { y: 34, opacity: 0, filter: 'blur(14px)', rotateX: 14, rotateY: 12 },
      {
        y: 0,
        opacity: 1,
        filter: 'blur(0px)',
        rotateX: 0,
        rotateY: 0,
        duration: 1,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: showcaseWrap,
          start: 'top 85%',
          once: true
        }
      }
    );
  }

  if (brandTrack && brandLists.length) {
    const brandLoop = gsap.to(brandLists, {
      xPercent: -50,
      ease: 'none',
      duration: 18,
      repeat: -1
    });

    ScrollTrigger.create({
      trigger: brandTrack,
      start: 'top 90%',
      end: 'bottom 20%',
      scrub: true,
      onUpdate: (self) => {
        const speed = 1 + self.progress * 0.35;
        brandLoop.timeScale(speed);
      }
    });
  }

  const contentItems = [
    ...Array.from(serviceCards),
    bookingCard,
    reviewCard,
    ...Array.from(brandCards)
  ].filter(Boolean);

  if (contentItems.length) {
    gsap.fromTo(
      contentItems,
      { y: 40, opacity: 0, filter: 'blur(16px)', scale: 0.985 },
      {
        y: 0,
        opacity: 1,
        filter: 'blur(0px)',
        scale: 1,
        duration: 1,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.services, .booking, .reviews, .brands-panel',
          start: 'top 85%',
          once: true
        }
      }
    );
  }

  gsap.to('.orb', {
    yPercent: 8,
    xPercent: 4,
    scale: 1.03,
    ease: 'power2.out',
    scrollTrigger: {
      trigger: '.hero',
      start: 'top 70%',
      end: 'bottom 20%',
      scrub: true
    }
  });

  window.setTimeout(() => {
    window.ScrollTrigger.refresh();
  }, 120);
}
