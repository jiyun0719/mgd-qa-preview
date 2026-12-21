// 상품 · 브랜드 · 부스 · 꾸미기/CCTV 배치 데이터 (백화점 4대 카테고리)
import * as THREE from 'three';
import { productAtlas, wrapCanvas, productLabelCanvas, textureFrom } from './textures.js';
import { L } from './layout.js';
import { attachProductGLB, glbEffectiveSize } from './glb.js';

const P = (id, brand, name, short, sub, tag, price, cost, qty, color, accent, kind, art, w, h, d, badge = null) => ({
  id, brand, name, short, sub, tag, price, cost, qty, color, accent, kind, art,
  size: [w, h, d], badge, deptName: '',
});

export const PRODUCTS = [
  /* ── 뷰티 ── */
  P('handcream', 'lumiere', '수분 핸드크림', '핸드크림', '시어버터 · 75ml', '뷰티', 2800, 1500, 12, '#efe6d8', '#b08d57', 'tube', 'tube', 0.055, 0.17, 0.055),
  P('lipbalm', 'lumiere', '벨벳 립밤', '립밤', '로즈 우드 · 4g', '뷰티', 1200, 600, 12, '#7c3a45', '#e8c98a', 'lipbalm', 'smallbox', 0.06, 0.075, 0.02),
  P('perfume', 'lumiere', '오 드 퍼퓸', '미니향수', 'Fig & Neroli · 30ml', '향수', 5500, 3000, 6, '#f0e2c4', '#a8842f', 'flacon', 'flacon', 0.075, 0.13, 0.06, 'BEST'),
  P('haircare', 'botanic', '실크 헤어 오일', '헤어오일', '아르간 · 100ml', '헤어케어', 12000, 6800, 6, '#d9c39a', '#8a6a3a', 'haircare', 'haircare', 0.06, 0.19, 0.06),
  P('bodymist', 'botanic', '시트러스 바디 미스트', '바디미스트', '상쾌한 시트러스 · 200ml', '바디케어', 14000, 7800, 6, '#e8e2c8', '#7a8a3a', 'bodymist', 'bodymist', 0.065, 0.2, 0.065),
  P('makeup_cushion', 'chic', '글로우 쿠션', '쿠션', 'SPF50 · 본품+리필', '색조', 32000, 18500, 4, '#e4cfc4', '#b08d57', 'makeup', 'makeup', 0.09, 0.03, 0.09, 'HIT'),
  P('lipstick', 'chic', '매트 립스틱', '립스틱', '로지 브릭 · 3.5g', '색조', 21000, 11500, 6, '#8a2a34', '#e8c98a', 'lipstick', 'lipstick', 0.035, 0.09, 0.035),

  /* ── 패션 · 잡화 ── */
  P('coat', 'atelier', '트렌치 코트', '트렌치코트', '코튼 개버딘 · 카멜', '여성복', 98000, 58000, 2, '#c4a882', '#6a4a2a', 'garment', 'garment', 0.34, 0.62, 0.12, 'NEW'),
  P('dress', 'atelier', '니트 원피스', '니트원피스', '울 70% · 차콜', '여성복', 76000, 44000, 2, '#4a4a52', '#c9a45c', 'garment', 'garment', 0.30, 0.58, 0.1),
  P('scarf', 'atelier', '캐시미어 머플러', '머플러', '100% 캐시미어 · 오트밀', '액세서리', 14000, 8000, 6, '#c4ab86', '#7a5a34', 'fold', 'fold', 0.26, 0.09, 0.16),
  P('suit', 'maisonH', '테일러드 수트', '수트', '울 슈퍼120s · 네이비', '남성복', 165000, 98000, 2, '#2b3444', '#c9a45c', 'garment', 'garment', 0.34, 0.6, 0.12, 'PREMIUM'),
  P('shoulderbag', 'maisonH', '마들렌 숄더백', '숄더백', '해외 명품 · 카프스킨', '명품 가방', 320000, 198000, 2, '#2a2620', '#c9a45c', 'bag', 'bag', 0.30, 0.24, 0.13),
  P('loafers', 'maisonH', '레더 로퍼', '로퍼', '이탈리안 레더 · 블랙', '신발', 59000, 34000, 3, '#1f1f22', '#8a6a3a', 'shoe', 'shoe', 0.26, 0.09, 0.1),
  P('bag', 'ode', '가죽 토트백', '토트백', '소가죽 · 카멜', '가방', 24000, 14000, 4, '#8a5a34', '#e8c98a', 'bag', 'bag', 0.3, 0.24, 0.12),
  P('heels', 'ode', '스트랩 힐', '스트랩힐', '스웨이드 · 7cm', '신발', 45000, 26000, 3, '#5a3a3e', '#c9a45c', 'shoe', 'shoe', 0.24, 0.13, 0.09),
  P('necklace', 'ode', '골드 체인 목걸이', '목걸이', '14K 도금 · 주얼리', '주얼리', 68000, 39000, 3, '#c9a45c', '#f0dda8', 'jewel', 'jewel', 0.14, 0.14, 0.06, 'GIFT'),
  P('denim', 'urban', '워싱 데님 재킷', '데님재킷', '오버핏 · 인디고', '진·캐주얼', 39000, 22500, 3, '#3a4a6a', '#c9a45c', 'garment', 'garment', 0.32, 0.56, 0.1),
  P('sneakers', 'urban', '클래식 스니커즈', '스니커즈', '화이트 레더', '스포츠·레저', 32000, 18500, 4, '#eceae4', '#2a2a2e', 'shoe', 'shoe', 0.27, 0.1, 0.1),
  P('duffel', 'urban', '스포츠 더플백', '더플백', '나일론 · 35L', '스포츠·레저', 28000, 16000, 4, '#2a3038', '#c9a45c', 'bag', 'bag', 0.32, 0.2, 0.16),
  P('kidsshoe', 'urban', '키즈 스니커즈', '키즈슈즈', '초등 · 210mm', '키즈', 18000, 10500, 6, '#e8b8b0', '#5a6a8a', 'shoe', 'shoe', 0.2, 0.08, 0.075),

  /* ── 식품 · 푸드코트 ── */
  P('americano', 'cafe', '시그니처 아메리카노', '아메리카노', 'ICED · 473ml', '커피', 3800, 1300, 12, '#f2e9da', '#4a3524', 'cup', 'cup', 0.085, 0.16, 0.085),
  P('croissant', 'cafe', '버터 크루아상', '크루아상', '매일 아침 구움', '베이커리', 4200, 1600, 12, '#e0b070', '#8a5a2a', 'pastry', 'pastry', 0.16, 0.07, 0.10, '오늘구움'),
  P('cake', 'cafe', '딸기 생크림 케이크', '케이크', '홀케이크 · 1호', '디저트', 26000, 14000, 4, '#f7e6e6', '#c4442f', 'cake', 'cake', 0.18, 0.13, 0.18),
  P('pasta', 'trattoria', '트러플 파스타', '파스타', '생면 · 블랙 트러플', '양식', 11000, 4500, 8, '#f4efe2', '#7c6a3a', 'plate', 'plate', 0.24, 0.06, 0.24),
  P('risotto', 'trattoria', '버섯 리조또', '리조또', '포르치니 · 파르미지아노', '양식', 13000, 5200, 8, '#efe6d2', '#8a6a3a', 'plate', 'plate', 0.24, 0.06, 0.24),
  P('fruit_set', 'greenmarket', '프리미엄 과일 세트', '과일세트', '샤인머스캣 · 애플망고', '신선식품', 42000, 26000, 4, '#e8d9b0', '#5a7a3a', 'crate', 'crate', 0.34, 0.14, 0.26, 'FRESH'),
  P('hanwoo', 'greenmarket', '1++ 한우 등심', '한우등심', '냉장 · 500g', '정육', 68000, 45000, 3, '#8a2a2a', '#e8c98a', 'meat', 'meat', 0.26, 0.06, 0.18),
  P('veggie_box', 'greenmarket', '유기농 채소 박스', '채소박스', '제철 채소 · 8종', '신선식품', 19000, 11000, 5, '#c8d4a8', '#4a6a2a', 'crate', 'crate', 0.32, 0.14, 0.24),
  P('gift_set', 'maisongift', '명절 프리미엄 세트', '선물세트', '한우 · 굴비 · 과일', '선물세트', 185000, 120000, 2, '#6a1f24', '#c9a45c', 'gift', 'gift', 0.34, 0.22, 0.3, 'GIFT'),
  P('wine', 'maisongift', '레드 와인 2병 세트', '와인세트', '카베르네 · 750ml×2', '주류·선물', 89000, 55000, 3, '#3a1a1e', '#c9a45c', 'wine', 'wine', 0.08, 0.3, 0.08),
  P('tea_set', 'maisongift', '프리미엄 티 세트', '티세트', '6종 티 · 티팟', '선물세트', 54000, 32000, 3, '#e8dcc4', '#7a5a34', 'teabox', 'smallbox', 0.26, 0.18, 0.12),

  /* ── 2F 가전 · 가구 · 리빙 ── */
  P('lamp', 'maisonL', '테이블 램프', '램프', '브라스 · 린넨 쉐이드', '조명', 32000, 18000, 4, '#2c2a26', '#c9a45c', 'lamp', 'lamp', 0.22, 0.44, 0.22),
  P('candle', 'maisonL', '시그니처 캔들', '캔들', 'Amber Woods · 220g', '홈프래그런스', 18000, 9500, 6, '#e8dcc4', '#a8842f', 'candle', 'candle', 0.10, 0.13, 0.10),
  P('diffuser', 'maisonL', '리드 디퓨저', '디퓨저', 'White Tea · 200ml', '홈프래그런스', 26000, 14500, 4, '#e4ddc8', '#8a7a5a', 'diffuser', 'diffuser', 0.09, 0.18, 0.09),
  P('vase', 'terra', '세라믹 화병', '화병', '핸드메이드 · 오프화이트', '오브제', 22000, 12000, 4, '#dcd3c2', '#8a7a5a', 'vase', 'vase', 0.16, 0.30, 0.16),
  P('throw', 'terra', '울 담요', '담요', '메리노 울 · 그레이', '패브릭', 38000, 22000, 4, '#8b8d92', '#4a4c52', 'throw', 'throw', 0.34, 0.12, 0.26),
  P('rug', 'terra', '핸드터프티드 러그', '러그', '울 100% · 120×80', '패브릭', 78000, 46000, 3, '#b0a08a', '#6a5a4a', 'rug', 'rug', 0.3, 0.16, 0.12),
  P('tv', 'techno', '65인치 UHD TV', 'TV', '4K · 스마트 TV', '생활가전', 1890000, 1250000, 1, '#15171a', '#8fb6d8', 'tv', 'tv', 0.62, 0.38, 0.05, 'BEST'),
  P('fridge', 'techno', '양문형 냉장고', '냉장고', '870L · 4도어', '생활가전', 2490000, 1680000, 1, '#e8e8e4', '#2a2a2e', 'fridge', 'fridge', 0.36, 0.62, 0.3),
  P('washer', 'techno', '드럼 세탁기', '세탁기', '25kg · 건조 겸용', '생활가전', 1450000, 950000, 1, '#e4e4e0', '#3a3a40', 'washer', 'washer', 0.34, 0.46, 0.34),
  P('purifier', 'techno', '공기청정기', '공기청정기', '30평형 · 헤파필터', '생활가전', 690000, 430000, 2, '#ecece8', '#7a9ab8', 'purifier', 'purifier', 0.16, 0.52, 0.16),
  P('sofa', 'form', '3인 리클라이너 소파', '소파', '이탈리안 레더 · 샌드', '가구', 1280000, 820000, 1, '#c4ae90', '#6a4a2a', 'sofa', 'sofa', 0.5, 0.3, 0.3),
  P('dtable', 'form', '원목 다이닝 테이블', '테이블', '오크 · 4인', '가구', 890000, 560000, 1, '#8a6a44', '#4a3524', 'dtable', 'dtable', 0.55, 0.28, 0.34),
  P('bedding', 'form', '프리미엄 침구 세트', '침구세트', '이집트 코튼 · 퀸', '침구', 320000, 195000, 2, '#e8e4dc', '#a8a49a', 'throw', 'bedding', 0.4, 0.16, 0.3),
  P('pot_set', 'kitchen', '스테인리스 냄비 3종', '냄비세트', '인덕션 · 3중 바닥', '주방용품', 189000, 115000, 2, '#c8ccd0', '#5a5a60', 'pot', 'pot', 0.26, 0.2, 0.26),
  P('tableware', 'kitchen', '본차이나 6인 식기', '식기세트', '화이트 · 24피스', '주방용품', 149000, 92000, 2, '#f4f2ec', '#c9a45c', 'tableware', 'tableware', 0.3, 0.12, 0.3),

  /* ── 2F 패션관 ── */
  P('blouse', 'mode', '실크 블라우스', '블라우스', '봄 시즌 · 아이보리', '여성복', 68000, 40000, 3, '#f2ead8', '#b08d57', 'garment', 'garment', 0.3, 0.56, 0.1, 'SEASON'),
  P('skirt', 'mode', '미디 플리츠 스커트', '스커트', '울 혼방 · 차콜', '여성복', 54000, 32000, 3, '#4a4a52', '#c9a45c', 'garment', 'garment', 0.28, 0.5, 0.09),
  P('boots', 'mode', '앵클 부츠', '앵클부츠', '카프스킨 · 브라운', '슈즈', 89000, 52000, 3, '#5a3a26', '#e8c98a', 'shoe', 'shoe', 0.24, 0.2, 0.1),
  P('hoodie', 'street', '오버핏 후디', '후디', '기모 · 그레이', '캐주얼', 42000, 24000, 4, '#8b8d92', '#2a2a2e', 'garment', 'garment', 0.32, 0.58, 0.12),
  P('puffer', 'street', '숏 패딩 재킷', '숏패딩', '구스 다운 · 블랙', '아우터', 129000, 78000, 2, '#22262c', '#c9a45c', 'garment', 'garment', 0.34, 0.6, 0.14, 'WINTER'),
  P('ballcap', 'street', '로고 볼캡', '볼캡', '코튼 트윌 · 네이비', '액세서리', 26000, 14500, 5, '#2b3444', '#e8c98a', 'cap', 'fold', 0.22, 0.09, 0.2),
  P('trainer', 'sport', '러닝 트레이너', '러닝화', '쿠셔닝 · 화이트', '스포츠', 79000, 46000, 3, '#eceae4', '#3a8a6a', 'shoe', 'shoe', 0.27, 0.1, 0.1),
  P('leggings', 'sport', '컴프레션 레깅스', '레깅스', '요가 · 블랙', '스포츠', 38000, 21000, 4, '#1f1f22', '#c9a45c', 'fold', 'fold', 0.2, 0.09, 0.16),
  P('sportbag', 'sport', '요가 매트백', '요가백', '캔버스 · 샌드', '스포츠', 32000, 18000, 4, '#c4ae90', '#6a4a2a', 'bag', 'bag', 0.3, 0.2, 0.14),
  P('oxford', 'shoebox', '클래식 옥스퍼드', '옥스퍼드', '스웨이드 · 토프', '슈즈', 96000, 58000, 2, '#6a5140', '#e8c98a', 'shoe', 'shoe', 0.26, 0.09, 0.1),
  P('sandal', 'shoebox', '레더 샌들', '샌들', '여름 · 브라운', '슈즈', 48000, 28000, 4, '#8a5a34', '#c9a45c', 'shoe', 'shoe', 0.22, 0.07, 0.09),
  P('belt', 'shoebox', '황동 버클 벨트', '벨트', '이탈리안 레더', '액세서리', 39000, 22000, 4, '#3a2a20', '#c9a45c', 'belt', 'smallbox', 0.16, 0.06, 0.16),

  /* ── 4F 컬처 · 키즈관 ── */
  P('novel', 'pageone', '베스트 소설', '소설', '이달의 화제작', '도서', 16800, 10500, 6, '#efe6d2', '#8a2a34', 'book', 'smallbox', 0.15, 0.21, 0.04),
  P('artbook', 'pageone', '아트북 컬렉션', '아트북', '컬러 도판 · 양장', '도서', 48000, 29000, 3, '#2b2b30', '#c9a45c', 'book', 'smallbox', 0.24, 0.3, 0.04),
  P('magazine', 'pageone', '라이프 매거진', '매거진', '월간 · 200p', '도서', 12000, 7000, 6, '#e8e2c8', '#3a6a8a', 'book', 'fold', 0.21, 0.05, 0.28),
  P('figure', 'toybox', '한정판 피규어', '피규어', '박스 포장 · 1/12', '토이', 42000, 25000, 3, '#d97a3a', '#2a2a2e', 'figure', 'smallbox', 0.16, 0.2, 0.15, 'LIMIT'),
  P('boardgame', 'toybox', '패밀리 보드게임', '보드게임', '2~5인 · 40분', '토이', 36000, 20000, 4, '#3a5a7a', '#e8c98a', 'boardgame', 'smallbox', 0.3, 0.08, 0.3),
  P('plush', 'toybox', '캐릭터 인형', '인형', '높이 30cm', '토이', 24000, 13000, 5, '#e8c8b0', '#8a5a34', 'plush', 'crate', 0.22, 0.22, 0.2),
  P('notebook', 'mono', '하드커버 노트', '노트', '도트 그리드 · A5', '문구', 9800, 5200, 8, '#e8dfcc', '#b08d57', 'notebook', 'smallbox', 0.15, 0.21, 0.02),
  P('fountainpen', 'mono', '만년필 세트', '만년필', 'F촉 · 잉크 2병', '문구', 58000, 35000, 3, '#1f1f22', '#c9a45c', 'pen', 'smallbox', 0.18, 0.06, 0.06, 'GIFT'),
  P('sticker', 'mono', '스티커 팩', '스티커', '다꾸 · 40장', '문구', 6500, 3200, 8, '#f0d8e0', '#8a5a8a', 'fold', 'fold', 0.14, 0.02, 0.18),
  P('kidtee', 'little', '키즈 프린트 티', '키즈티', '면 100% · 110~150', '키즈', 19000, 11000, 5, '#e8b8b0', '#5a6a8a', 'garment', 'garment', 0.24, 0.4, 0.08),
  P('kidpants', 'little', '키즈 조거 팬츠', '키즈팬츠', '기모 · 네이비', '키즈', 26000, 15000, 4, '#2b3444', '#c9a45c', 'fold', 'fold', 0.22, 0.09, 0.18),
  P('kidbag', 'little', '어린이 백팩', '키즈백팩', '캐릭터 · 경량', '키즈', 32000, 18500, 4, '#e0a34d', '#4a6a2a', 'bag', 'bag', 0.26, 0.32, 0.14),

  /* ── B1 푸드코트 · 식품관 ── */
  P('baguette', 'bakery', '바게트', '바게트', '천연 발효 · 당일 구움', '베이커리', 4500, 1700, 8, '#e0b070', '#8a5a2a', 'pastry', 'pastry', 0.3, 0.08, 0.09),
  P('tart', 'bakery', '과일 타르트', '타르트', '제철 과일 · 1개', '디저트', 7500, 3200, 6, '#f2d89a', '#c4442f', 'cake', 'cake', 0.12, 0.06, 0.12),
  P('sourdough', 'bakery', '사워도우 식빵', '사워도우', '통밀 · 1斤', '베이커리', 8900, 4200, 6, '#c98a4a', '#6a3a1a', 'pastry', 'pastry', 0.26, 0.12, 0.2),
  P('sandwich', 'deli', '클럽 샌드위치', '샌드위치', '터키 · 치즈 · 1팩', '델리', 8900, 4000, 8, '#f0e2c4', '#4a6a2a', 'pastry', 'pastry', 0.2, 0.07, 0.14),
  P('salad', 'deli', '시저 샐러드', '샐러드', '로메인 · 그릴드 치킨', '델리', 9800, 4300, 8, '#c8d4a8', '#e8c25a', 'plate', 'plate', 0.22, 0.08, 0.22),
  P('eggs', 'grocer', '유기농 달걀 10구', '달걀', '동물복지 · 10구', '신선식품', 6900, 3800, 6, '#e8d9b0', '#8a6a3a', 'crate', 'crate', 0.28, 0.1, 0.18),
  P('milk', 'grocer', '목초 우유 1L', '우유', '저온살균 · 1L', '신선식품', 4200, 2400, 8, '#f4f2ec', '#3a6a8a', 'carton', 'smallbox', 0.09, 0.24, 0.09),
  P('cheese', 'grocer', '치즈 플래터', '치즈', '3종 · 200g', '신선식품', 14800, 8600, 4, '#e8c25a', '#8a6a2a', 'crate', 'crate', 0.24, 0.08, 0.2),
  P('sushi_set', 'sushi', '모둠 초밥 12P', '초밥세트', '숙성 · 당일 제조', '일식', 18900, 10500, 5, '#f4efe2', '#c4442f', 'plate', 'plate', 0.3, 0.09, 0.3, 'FRESH'),
  P('ramen', 'sushi', '돈코츠 라멘', '라멘', '진한 육수 · 차슈', '일식', 11500, 5200, 6, '#e8c89a', '#8a3a2a', 'plate', 'plate', 0.26, 0.1, 0.26),

  /* ── 브랜드별 품목 확대 (2026-12-15 · 브랜드마다 5종 라인업) ── */
  /* 뷰티 */
  P('cleanser', 'lumiere', '수분 클렌징 젤', '클렌저', 'MILD FOAM · 150ML', '클렌징', 3200, 1700, 12, '#e8e6da', '#b08d57', 'tube', 'tube', 0.06, 0.18, 0.06),
  P('sunessence', 'lumiere', '데일리 선 에센스', '선에센스', 'SPF50+ · 50ML', '선케어', 4200, 2300, 12, '#f4ecd2', '#a8842f', 'tube', 'tube', 0.05, 0.16, 0.05),
  P('shampoo', 'botanic', '두피 케어 샴푸', '샴푸', 'TEA TREE · 500ML', '헤어케어', 18000, 9800, 6, '#dfe8d4', '#5a7a3a', 'haircare', 'haircare', 0.07, 0.22, 0.07),
  P('bodycream', 'botanic', '시어 바디 크림', '바디크림', 'NOURISHING · 200ML', '바디케어', 16000, 8800, 6, '#f0e8d4', '#8a7a4a', 'smallbox', 'smallbox', 0.09, 0.09, 0.09),
  P('palette', 'chic', '9색 아이섀도 팔레트', '섀도팔레트', '9 SHADES · ROSY', '색조', 38000, 21000, 4, '#e0c8c4', '#8a2a44', 'smallbox', 'smallbox', 0.11, 0.025, 0.11, 'NEW'),
  P('mascara', 'chic', '볼륨 마스카라', '마스카라', 'BLACK · 8G', '색조', 24000, 13000, 6, '#1f1f22', '#c9a45c', 'lipstick', 'lipstick', 0.025, 0.11, 0.025),

  /* 패션 · 잡화 */
  P('fedora', 'atelier', '울 페도라', '페도라', 'FELT · CAMEL', '액세서리', 52000, 30000, 3, '#c4a882', '#4a3524', 'cap', 'fold', 0.24, 0.12, 0.24),
  P('gloves', 'atelier', '가죽 장갑', '장갑', 'LAMBSKIN · BLACK', '액세서리', 34000, 19000, 4, '#1f1f22', '#c9a45c', 'fold', 'fold', 0.18, 0.05, 0.22),
  P('wallet', 'maisonH', '머니 클립 월릿', '월릿', 'CALFSKIN · BLACK', '명품 잡화', 235000, 145000, 3, '#221f1c', '#c9a45c', 'smallbox', 'smallbox', 0.12, 0.03, 0.09, 'GIFT'),
  P('cufflinks', 'maisonH', '옥스퍼드 커프스링크', '커프스링크', 'RHODIUM · PAIR', '주얼리', 118000, 69000, 3, '#c8ccd0', '#2b3444', 'jewel', 'jewel', 0.08, 0.06, 0.08),
  P('cardholder', 'ode', '카드 홀더', '카드지갑', 'GRAINED LEATHER', '가방·잡화', 96000, 56000, 4, '#3a2a20', '#c9a45c', 'smallbox', 'smallbox', 0.1, 0.02, 0.075),
  P('bangle', 'ode', '골드 뱅글', '뱅글', 'BRASS · ONE SIZE', '주얼리', 74000, 43000, 3, '#c9a45c', '#f0dda8', 'jewel', 'jewel', 0.1, 0.06, 0.1),
  P('sweatshirt', 'urban', '로고 스웨트셔츠', '맨투맨', 'HEAVY COTTON · GREY', '캐주얼', 42000, 24000, 4, '#8b8d92', '#2a2a2e', 'garment', 'garment', 0.32, 0.56, 0.12),
  P('crossbody', 'urban', '나일론 크로스백', '크로스백', 'UTILITY · BLACK', '가방', 26000, 15000, 4, '#2a3038', '#c9a45c', 'bag', 'bag', 0.24, 0.16, 0.1),

  /* 식품 */
  P('flatwhite', 'cafe', '플랫 화이트', '플랫화이트', 'DOUBLE SHOT · 355ml', '커피', 4200, 1500, 12, '#f2e9da', '#6a4a2a', 'cup', 'cup', 0.08, 0.15, 0.08),
  P('cookie', 'cafe', '초코 칩 쿠키', '쿠키', '3 PCS · 당일 구움', '베이커리', 3500, 1400, 12, '#c99a5a', '#5a3520', 'pastry', 'pastry', 0.12, 0.05, 0.12),
  P('lasagna', 'trattoria', '비프 라자냐', '라자냐', 'OVEN BAKED · 1인', '양식', 12500, 5100, 8, '#e8c9a0', '#8a3a2a', 'plate', 'plate', 0.22, 0.07, 0.22),
  P('tiramisu', 'trattoria', '티라미수', '티라미수', 'MASCARPONE · 컵', '디저트', 8500, 3400, 6, '#e8dcc4', '#5a3a2a', 'cake', 'cake', 0.1, 0.08, 0.1),
  P('salmon', 'greenmarket', '노르웨이 생연어', '생연어', 'SASHIMI · 300g', '수산', 32000, 21000, 3, '#e88a6a', '#e8c98a', 'meat', 'meat', 0.24, 0.06, 0.16),
  P('mushroom', 'greenmarket', '표고버섯 3팩', '표고버섯', '국산 · 친환경', '신선식품', 12000, 6800, 5, '#d9c4a0', '#5a4520', 'crate', 'crate', 0.28, 0.12, 0.22),
  P('honeyset', 'maisongift', '프리미엄 꿀 세트', '꿀세트', 'ACACIA · 2병', '선물세트', 46000, 27000, 3, '#e8c86a', '#7a5a20', 'teabox', 'smallbox', 0.24, 0.16, 0.12),
  P('sparkling', 'maisongift', '스파클링 와인', '스파클링', 'BRUT · 750ml', '주류·선물', 62000, 38000, 4, '#d8e0c4', '#c9a45c', 'wine', 'wine', 0.08, 0.3, 0.08),

  /* 2F */
  P('cardigan', 'mode', '캐시미어 가디건', '가디건', 'CASHMERE · CREAM', '여성복', 118000, 68000, 2, '#efe6d2', '#b08d57', 'garment', 'garment', 0.32, 0.58, 0.11),
  P('tote', 'mode', '레더 토트', '토트', 'GRAINED · TAN', '가방', 86000, 50000, 3, '#a87a4a', '#4a3524', 'bag', 'bag', 0.3, 0.26, 0.13),
  P('cargo', 'street', '카고 와이드 팬츠', '카고팬츠', 'RIPSTOP · KHAKI', '캐주얼', 52000, 30000, 3, '#8a8258', '#2a2a2e', 'fold', 'fold', 0.24, 0.09, 0.2),
  P('beanie', 'street', '니트 비니', '비니', 'RIBBED · BLACK', '액세서리', 19000, 10500, 6, '#22262c', '#c9a45c', 'cap', 'fold', 0.16, 0.1, 0.16),
  P('windbreaker', 'sport', '윈드브레이커', '바람막이', 'PACKABLE · NAVY', '아우터', 89000, 52000, 3, '#2b3444', '#7ad0b0', 'garment', 'garment', 0.32, 0.56, 0.11),
  P('bottle', 'sport', '스포츠 보틀', '보틀', 'INSULATED · 600ml', '스포츠', 22000, 12000, 5, '#3a8a6a', '#e8e8e4', 'tube', 'tube', 0.08, 0.24, 0.08),
  P('loafer', 'shoebox', '페니 로퍼', '페니로퍼', 'CALFSKIN · BLACK', '슈즈', 108000, 64000, 2, '#1f1f22', '#8a6a3a', 'shoe', 'shoe', 0.26, 0.09, 0.1),
  P('carekit', 'shoebox', '슈케어 키트', '슈케어', 'CREAM · BRUSH · CLOTH', '액세서리', 24000, 13000, 4, '#e8dcc4', '#4a3524', 'smallbox', 'smallbox', 0.18, 0.06, 0.12),

  /* 3F */
  P('roomspray', 'maisonL', '룸 스프레이', '룸스프레이', 'FIG LEAF · 150ml', '홈프래그런스', 24000, 13500, 5, '#e8e2d0', '#7a8a5a', 'bodymist', 'bodymist', 0.065, 0.19, 0.065),
  P('photoframe', 'maisonL', '황동 포토 프레임', '포토프레임', 'BRASS · 5×7', '오브제', 29000, 16000, 4, '#c9a45c', '#4a3524', 'smallbox', 'smallbox', 0.2, 0.02, 0.15),
  P('planter', 'terra', '세라믹 플랜터', '플랜터', 'MATTE · SAND', '오브제', 26000, 14500, 4, '#d8ccb4', '#6a5a4a', 'vase', 'vase', 0.2, 0.26, 0.2),
  P('linen_cushion', 'terra', '린넨 쿠션', '쿠션', 'WASHED LINEN · 45cm', '패브릭', 32000, 18000, 4, '#ddd6c6', '#8a7a5a', 'throw', 'throw', 0.3, 0.12, 0.3),
  P('speaker', 'techno', '무선 스피커', '스피커', '360° SOUND · 30W', '음향가전', 219000, 138000, 2, '#2a2a2e', '#8fb6d8', 'smallbox', 'smallbox', 0.18, 0.18, 0.18, 'NEW'),
  P('aircon', 'techno', '벽걸이 에어컨', '에어컨', '18평 · 인버터', '생활가전', 1290000, 860000, 1, '#f4f4f0', '#7a9ab8', 'purifier', 'purifier', 0.5, 0.24, 0.2),
  P('armchair', 'form', '라운지 체어', '체어', 'BOUCLÉ · IVORY', '가구', 640000, 400000, 1, '#e4dcc8', '#6a4a2a', 'sofa', 'sofa', 0.44, 0.34, 0.4),
  P('nightstand', 'form', '원목 협탁', '협탁', 'OAK · 2단', '가구', 320000, 195000, 2, '#8a6a44', '#4a3524', 'dtable', 'dtable', 0.34, 0.26, 0.3),
  P('knife', 'kitchen', '셰프 나이프 세트', '나이프', '3 PCS · STAINLESS', '주방용품', 129000, 79000, 2, '#2a2a2e', '#c8ccd0', 'smallbox', 'smallbox', 0.26, 0.04, 0.12),
  P('mug', 'kitchen', '세라믹 머그 4종', '머그세트', 'STONEWARE · 350ml', '주방용품', 46000, 27000, 4, '#efe8dc', '#8a6a4a', 'tableware', 'tableware', 0.26, 0.1, 0.26),

  /* 4F */
  P('poetry', 'pageone', '시집 컬렉션', '시집', '모던 시선 · 양장', '도서', 14000, 8800, 6, '#2b3a4a', '#c9a45c', 'book', 'smallbox', 0.14, 0.2, 0.04),
  P('travelguide', 'pageone', '여행 가이드북', '가이드북', '2027 EDITION', '도서', 22000, 13000, 5, '#3a6a5a', '#e8e2c8', 'book', 'smallbox', 0.16, 0.22, 0.05),
  P('puzzle', 'toybox', '1000피스 퍼즐', '퍼즐', 'LANDSCAPE · 1000p', '토이', 28000, 16000, 4, '#4a6a8a', '#e8c98a', 'smallbox', 'smallbox', 0.28, 0.06, 0.22),
  P('diecast', 'toybox', '다이캐스트 카', '다이캐스트', '1:32 · METAL', '토이', 18000, 10000, 5, '#c4442f', '#2a2a2e', 'smallbox', 'smallbox', 0.16, 0.08, 0.07),
  P('washi', 'mono', '마스킹 테이프 세트', '마스킹테이프', '5 ROLLS · PASTEL', '문구', 12000, 6500, 8, '#f0d8e0', '#8a5a8a', 'fold', 'fold', 0.16, 0.05, 0.12),
  P('planner', 'mono', '위클리 플래너', '플래너', '2027 · A5', '문구', 14000, 7800, 8, '#e8dfcc', '#3a6a8a', 'book', 'smallbox', 0.15, 0.21, 0.02),
  P('kidcap', 'little', '키즈 볼캡', '키즈캡', 'COTTON · 48~52', '키즈', 16000, 9000, 6, '#e0a34d', '#4a6a2a', 'cap', 'fold', 0.18, 0.09, 0.18),
  P('kidsocks', 'little', '키즈 양말 5종', '키즈양말', 'COTTON · 110~150', '키즈', 12000, 6500, 8, '#f0e0d8', '#5a6a8a', 'fold', 'fold', 0.14, 0.04, 0.2),

  /* B1 */
  P('pretzel', 'bakery', '솔티드 프레첼', '프레첼', 'BUTTER · 당일 구움', '베이커리', 4800, 1900, 8, '#c98a4a', '#e8dcc4', 'pastry', 'pastry', 0.16, 0.06, 0.14),
  P('muffin', 'bakery', '블루베리 머핀', '머핀', '2 PCS · 컵케이크', '디저트', 6200, 2600, 8, '#d8c0a0', '#5a3a6a', 'cake', 'cake', 0.1, 0.09, 0.1),
  P('wrap', 'deli', '그릴드 치킨 랩', '랩', 'TORILLA · 1팩', '델리', 8200, 3700, 8, '#f0e2c4', '#4a6a2a', 'pastry', 'pastry', 0.18, 0.06, 0.12),
  P('soup', 'deli', '토마토 수프', '수프', 'SLOW COOKED · 350ml', '델리', 7400, 3200, 6, '#c4442f', '#e8dcc4', 'plate', 'plate', 0.18, 0.08, 0.18),
  P('yogurt', 'grocer', '그릭 요거트', '요거트', 'PLAIN · 450g', '유제품', 7800, 4300, 6, '#f7f4ec', '#3a6a8a', 'smallbox', 'smallbox', 0.1, 0.12, 0.1),
  P('butter', 'grocer', '발효 버터', '버터', 'CULTURED · 200g', '유제품', 9200, 5200, 6, '#f4e6b8', '#c9a45c', 'smallbox', 'smallbox', 0.11, 0.06, 0.07),
  P('sashimi', 'sushi', '참치 사시미', '사시미', 'HON MAGURO · 8P', '일식', 26000, 15000, 4, '#c4445a', '#f4efe2', 'plate', 'plate', 0.26, 0.07, 0.26, 'PREMIUM'),
  P('udon', 'sushi', '가케 우동', '우동', 'SANUKI · 따뜻하게', '일식', 9500, 4100, 6, '#e8dcc0', '#8a6a3a', 'plate', 'plate', 0.24, 0.1, 0.24),
];

/* 3D 상표 · 패키징은 전부 영어 — 한국어는 태블릿 UI(주문·진열 설명)에만 쓴다. */
const EN = {
  handcream: ['HYDRATING HAND CREAM', 'SHEA BUTTER · 75ML', 'HAND CREAM'],
  lipbalm: ['VELVET LIP BALM', 'ROSE WOOD · 4G', 'LIP BALM'],
  perfume: ['EAU DE PARFUM', 'FIG & NEROLI · 30ML', 'PERFUME'],
  haircare: ['SILK HAIR OIL', 'ARGAN · 100ML', 'HAIR OIL'],
  bodymist: ['CITRUS BODY MIST', 'FRESH CITRUS · 200ML', 'BODY MIST'],
  makeup_cushion: ['GLOW CUSHION', 'SPF50+ · REFILL SET', 'CUSHION'],
  lipstick: ['MATTE LIPSTICK', 'ROSY BRICK · 3.5G', 'LIPSTICK'],
  coat: ['TRENCH COAT', 'COTTON GABARDINE · CAMEL', 'TRENCH COAT'],
  dress: ['KNIT DRESS', 'WOOL 70% · CHARCOAL', 'KNIT DRESS'],
  scarf: ['CASHMERE MUFFLER', '100% CASHMERE · OAT', 'MUFFLER'],
  suit: ['TAILORED SUIT', 'WOOL SUPER 120s · NAVY', 'SUIT'],
  shoulderbag: ['MADELEINE SHOULDER BAG', 'CALFSKIN · NOIR', 'SHOULDER BAG'],
  loafers: ['LEATHER LOAFERS', 'ITALIAN LEATHER · BLACK', 'LOAFERS'],
  bag: ['LEATHER TOTE BAG', 'CALFSKIN · CAMEL', 'TOTE BAG'],
  heels: ['STRAP HEELS', 'SUEDE · 7CM', 'HEELS'],
  necklace: ['GOLD CHAIN NECKLACE', '14K PLATED · JEWELRY', 'NECKLACE'],
  denim: ['WASHED DENIM JACKET', 'OVERSIZED · INDIGO', 'DENIM JACKET'],
  sneakers: ['CLASSIC SNEAKERS', 'WHITE LEATHER', 'SNEAKERS'],
  duffel: ['SPORTS DUFFEL BAG', 'NYLON · 35L', 'DUFFEL BAG'],
  kidsshoe: ['KIDS SNEAKERS', 'EU 32 · PINK', 'KIDS SHOES'],
  americano: ['SIGNATURE AMERICANO', 'ICED · 473ML', 'AMERICANO'],
  croissant: ['BUTTER CROISSANT', 'BAKED DAILY', 'CROISSANT'],
  cake: ['STRAWBERRY CREAM CAKE', 'WHOLE CAKE · NO.1', 'CAKE'],
  pasta: ['TRUFFLE PASTA', 'FRESH · BLACK TRUFFLE', 'PASTA'],
  risotto: ['MUSHROOM RISOTTO', 'PORCINI · PARMIGIANO', 'RISOTTO'],
  fruit_set: ['PREMIUM FRUIT SET', 'SHINE MUSCAT · MANGO', 'FRUIT SET'],
  hanwoo: ['1++ HANWOO SIRLOIN', 'CHILLED · 500G', 'HANWOO'],
  veggie_box: ['ORGANIC VEG BOX', '8 SEASONAL ITEMS', 'VEG BOX'],
  gift_set: ['PREMIUM GIFT SET', 'HANWOO · FISH · FRUIT', 'GIFT SET'],
  wine: ['RED WINE DUO', 'CABERNET · 750ML×2', 'WINE SET'],
  tea_set: ['PREMIUM TEA SET', '6 TEAS · TEAPOT', 'TEA SET'],
  lamp: ['TABLE LAMP', 'BRASS · LINEN SHADE', 'LAMP'],
  candle: ['SIGNATURE CANDLE', 'AMBER WOODS · 220G', 'CANDLE'],
  diffuser: ['REED DIFFUSER', 'WHITE TEA · 200ML', 'DIFFUSER'],
  vase: ['CERAMIC VASE', 'HANDMADE · OFF WHITE', 'VASE'],
  throw: ['WOOL THROW', 'MERINO · GREY', 'THROW'],
  rug: ['HAND TUFTED RUG', 'WOOL 100% · 120×80', 'RUG'],
  tv: ['65" UHD TV', '4K · SMART TV', 'UHD TV'],
  fridge: ['FRENCH DOOR FRIDGE', '870L · 4 DOOR', 'FRIDGE'],
  washer: ['DRUM WASHER', '25KG · DRYER COMBO', 'WASHER'],
  purifier: ['AIR PURIFIER', 'HEPA · 30 PYEONG', 'PURIFIER'],
  sofa: ['3-SEAT RECLINER', 'ITALIAN LEATHER · SAND', 'SOFA'],
  dtable: ['OAK DINING TABLE', 'FOR 4 · OAK', 'TABLE'],
  bedding: ['PREMIUM BEDDING SET', 'EGYPTIAN COTTON · QUEEN', 'BEDDING'],
  pot_set: ['STEEL POT SET 3P', 'INDUCTION · 3-PLY', 'POT SET'],
  tableware: ['BONE CHINA 6P', 'WHITE · 24 PIECES', 'TABLEWARE'],
  blouse: ['SILK BLOUSE', 'SPRING · IVORY', 'BLOUSE'],
  skirt: ['MIDI PLEATS SKIRT', 'WOOL BLEND · CHARCOAL', 'SKIRT'],
  boots: ['ANKLE BOOTS', 'CALFSKIN · BROWN', 'BOOTS'],
  hoodie: ['OVERSIZED HOODIE', 'FLEECE · GREY', 'HOODIE'],
  puffer: ['SHORT PUFFER JACKET', 'GOOSE DOWN · BLACK', 'PUFFER'],
  ballcap: ['LOGO BALL CAP', 'COTTON TWILL · NAVY', 'BALL CAP'],
  trainer: ['RUNNING TRAINER', 'CUSHIONED · WHITE', 'RUNNER'],
  leggings: ['COMPRESSION LEGGINGS', 'YOGA · BLACK', 'LEGGINGS'],
  sportbag: ['YOGA MAT BAG', 'CANVAS · SAND', 'MAT BAG'],
  oxford: ['CLASSIC OXFORD', 'SUEDE · TAUPE', 'OXFORD'],
  sandal: ['LEATHER SANDAL', 'SUMMER · BROWN', 'SANDAL'],
  belt: ['BRASS BUCKLE BELT', 'ITALIAN LEATHER', 'BELT'],
  novel: ['BESTSELLING NOVEL', 'THIS MONTH', 'NOVEL'],
  artbook: ['ART BOOK COLLECTION', 'COLOR PLATES · HARDCOVER', 'ART BOOK'],
  magazine: ['LIFE MAGAZINE', 'MONTHLY · 200P', 'MAGAZINE'],
  figure: ['LIMITED FIGURE', 'BOXED · 1/12', 'FIGURE'],
  boardgame: ['FAMILY BOARD GAME', '2~5 PLAYERS · 40MIN', 'BOARD GAME'],
  plush: ['CHARACTER PLUSH', 'HEIGHT 30CM', 'PLUSH'],
  notebook: ['HARDCOVER NOTE', 'DOT GRID · A5', 'NOTEBOOK'],
  fountainpen: ['FOUNTAIN PEN SET', 'F NIB · 2 INKS', 'FOUNTAIN PEN'],
  sticker: ['STICKER PACK', '40 SHEETS', 'STICKER'],
  kidtee: ['KIDS PRINT TEE', 'COTTON 100% · 110~150', 'KIDS TEE'],
  kidpants: ['KIDS JOGGER PANTS', 'FLEECE · NAVY', 'KIDS PANTS'],
  kidbag: ['KIDS BACKPACK', 'LIGHTWEIGHT · 20L', 'KIDS BAG'],
  baguette: ['BAGUETTE', 'NATURAL LEAVEN · DAILY', 'BAGUETTE'],
  tart: ['FRUIT TART', 'SEASONAL · 1 PC', 'TART'],
  sourdough: ['SOURDOUGH LOAF', 'WHOLE WHEAT · 1 LOAF', 'SOURDOUGH'],
  sandwich: ['CLUB SANDWICH', 'TURKEY · CHEESE · 1PACK', 'SANDWICH'],
  salad: ['CAESAR SALAD', 'ROMAINE · GRILLED CHICKEN', 'SALAD'],
  eggs: ['ORGANIC EGGS 10', 'FREE RANGE · 10 PCS', 'EGGS'],
  milk: ['GRASS FED MILK 1L', 'LOW TEMP · 1L', 'MILK'],
  cheese: ['CHEESE PLATTER', '3 KINDS · 200G', 'CHEESE'],
  sushi_set: ['SUSHI SET 12P', 'AGED · MADE TODAY', 'SUSHI SET'],
  ramen: ['TONKOTSU RAMEN', 'RICH BROTH · CHASHU', 'RAMEN'],
  cleanser: ['GENTLE CLEANSING GEL', 'MILD FOAM · 150ML', 'CLEANSER'],
  sunessence: ['DAILY SUN ESSENCE', 'SPF50+ PA++++ · 50ML', 'SUN ESSENCE'],
  shampoo: ['SCALP CARE SHAMPOO', 'TEA TREE · 500ML', 'SHAMPOO'],
  bodycream: ['SHEA BODY CREAM', 'NOURISHING · 200ML', 'BODY CREAM'],
  palette: ['EYE SHADOW PALETTE', '9 SHADES · ROSY', 'PALETTE'],
  mascara: ['VOLUME MASCARA', 'BLACK · 8G', 'MASCARA'],
  fedora: ['WOOL FEDORA', 'FELT · CAMEL', 'FEDORA'],
  gloves: ['LEATHER GLOVES', 'LAMBSKIN · BLACK', 'GLOVES'],
  wallet: ['MONEY CLIP WALLET', 'CALFSKIN · BLACK', 'WALLET'],
  cufflinks: ['OXFORD CUFFLINKS', 'RHODIUM · PAIR', 'CUFFLINKS'],
  cardholder: ['CARD HOLDER', 'GRAINED LEATHER', 'CARD HOLDER'],
  bangle: ['GOLD BANGLE', 'BRASS · ONE SIZE', 'BANGLE'],
  sweatshirt: ['LOGO SWEATSHIRT', 'HEAVY COTTON · GREY', 'SWEATSHIRT'],
  crossbody: ['NYLON CROSSBODY', 'UTILITY · BLACK', 'CROSSBODY'],
  flatwhite: ['FLAT WHITE', 'DOUBLE SHOT · 355ML', 'FLAT WHITE'],
  cookie: ['CHOCO CHIP COOKIE', '3 PCS · BAKED DAILY', 'COOKIE'],
  lasagna: ['BEEF LASAGNA', 'OVEN BAKED · 1 SERVING', 'LASAGNA'],
  tiramisu: ['TIRAMISU', 'MASCARPONE · CUP', 'TIRAMISU'],
  salmon: ['NORWEGIAN SALMON', 'SASHIMI · 300G', 'SALMON'],
  mushroom: ['SHIITAKE 3 PACK', 'LOCAL · ECO FARM', 'SHIITAKE'],
  honeyset: ['PREMIUM HONEY SET', 'ACACIA · 2 JARS', 'HONEY SET'],
  sparkling: ['SPARKLING WINE', 'BRUT · 750ML', 'SPARKLING'],
  cardigan: ['CASHMERE CARDIGAN', 'CASHMERE · CREAM', 'CARDIGAN'],
  tote: ['LEATHER TOTE', 'GRAINED · TAN', 'TOTE'],
  cargo: ['CARGO WIDE PANTS', 'RIPSTOP · KHAKI', 'CARGO PANTS'],
  beanie: ['KNIT BEANIE', 'RIBBED · BLACK', 'BEANIE'],
  windbreaker: ['WINDBREAKER', 'PACKABLE · NAVY', 'WINDBREAKER'],
  bottle: ['SPORTS BOTTLE', 'INSULATED · 600ML', 'BOTTLE'],
  loafer: ['PENNY LOAFER', 'CALFSKIN · BLACK', 'PENNY LOAFER'],
  carekit: ['SHOE CARE KIT', 'CREAM · BRUSH · CLOTH', 'SHOE CARE'],
  roomspray: ['ROOM SPRAY', 'FIG LEAF · 150ML', 'ROOM SPRAY'],
  photoframe: ['BRASS PHOTO FRAME', 'BRASS · 5×7', 'PHOTO FRAME'],
  planter: ['CERAMIC PLANTER', 'MATTE · SAND', 'PLANTER'],
  linen_cushion: ['LINEN CUSHION', 'WASHED LINEN · 45CM', 'CUSHION'],
  speaker: ['WIRELESS SPEAKER', '360° SOUND · 30W', 'SPEAKER'],
  aircon: ['WALL AIR CONDITIONER', '18 PYEONG · INVERTER', 'AIR CON'],
  armchair: ['LOUNGE CHAIR', 'BOUCLÉ · IVORY', 'CHAIR'],
  nightstand: ['OAK NIGHTSTAND', 'OAK · 2 DRAWERS', 'NIGHTSTAND'],
  knife: ['CHEF KNIFE SET', '3 PCS · STAINLESS', 'KNIFE SET'],
  mug: ['CERAMIC MUG 4P', 'STONEWARE · 350ML', 'MUG SET'],
  poetry: ['POETRY COLLECTION', 'MODERN VERSE · HARDCOVER', 'POETRY'],
  travelguide: ['TRAVEL GUIDE BOOK', '2027 EDITION', 'GUIDE BOOK'],
  puzzle: ['1000 PIECE PUZZLE', 'LANDSCAPE · 1000P', 'PUZZLE'],
  diecast: ['DIECAST CAR', '1:32 · METAL', 'DIECAST'],
  washi: ['MASKING TAPE SET', '5 ROLLS · PASTEL', 'WASHI TAPE'],
  planner: ['WEEKLY PLANNER', '2027 · A5', 'PLANNER'],
  kidcap: ['KIDS BALL CAP', 'COTTON · 48~52', 'KIDS CAP'],
  kidsocks: ['KIDS SOCKS 5P', 'COTTON · 110~150', 'KIDS SOCKS'],
  pretzel: ['SALTED PRETZEL', 'BUTTER · BAKED DAILY', 'PRETZEL'],
  muffin: ['BLUEBERRY MUFFIN', '2 PCS · CUPCAKE', 'MUFFIN'],
  wrap: ['GRILLED CHICKEN WRAP', 'TORTILLA · 1 PACK', 'WRAP'],
  soup: ['TOMATO SOUP', 'SLOW COOKED · 350ML', 'SOUP'],
  yogurt: ['GREEK YOGURT', 'PLAIN · 450G', 'YOGURT'],
  butter: ['CULTURED BUTTER', 'CULTURED · 200G', 'BUTTER'],
  sashimi: ['TUNA SASHIMI', 'HON MAGURO · 8P', 'SASHIMI'],
  udon: ['KAKE UDON', 'SANUKI · HOT', 'UDON'],
};
PRODUCTS.forEach((p) => {
  const e = EN[p.id] || [p.id.toUpperCase(), '', p.short];
  p.en = e[0]; p.subEn = e[1]; p.shortEn = e[2];
});

export const BY_ID = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
PRODUCTS.forEach((p) => { p.boxPrice = Math.round(p.cost * p.qty); });

/* ── 실사형 CC0 .glb 상품 매핑 (1차: 1F 뷰티·패션 & B1 푸드 핵심 품목) ──
   pid → [GLB key, 맞춤 방식] · GLB 로딩 전/실패 시에는 기존 코드 메시가 그대로 남는다.
   contain = size[w,h,d] 박스 안에 균등 축소 · fitXH = 너비·높이만 맞추고 깊이는 자연 비율(신발·가방) ·
   height = 높이 기준(maxW 상한) — 립스틱·와인처럼 실제 비율이 긴 상품 */
export const PRODUCT_GLB = {
  perfume: ['perfume-bottle', { mode: 'contain' }],
  lipstick: ['lipstick', { mode: 'height' }],
  mascara: ['lipstick', { mode: 'height' }],
  makeup_cushion: ['cosmetic-jar', { mode: 'contain' }],
  bodycream: ['cosmetic-jar', { mode: 'contain' }],
  bodymist: ['pump-bottle', { mode: 'contain' }],
  roomspray: ['pump-bottle', { mode: 'contain' }],
  haircare: ['shampoo-bottle', { mode: 'contain' }],
  shampoo: ['shampoo-bottle', { mode: 'contain' }],
  handcream: ['cosmetic-squeeze-tube', { mode: 'contain' }],
  cleanser: ['cosmetic-squeeze-tube', { mode: 'contain' }],
  sunessence: ['cosmetic-squeeze-tube', { mode: 'contain' }],
  shoulderbag: ['handbag', { mode: 'fitXH' }],
  bag: ['handbag', { mode: 'fitXH' }],
  duffel: ['handbag', { mode: 'fitXH' }],
  sportbag: ['handbag', { mode: 'fitXH' }],
  kidbag: ['handbag', { mode: 'fitXH' }],
  crossbody: ['handbag', { mode: 'fitXH' }],
  tote: ['handbag', { mode: 'fitXH' }],
  heels: ['high-heels', { mode: 'fitXH' }],
  sneakers: ['sneaker', { mode: 'fitXH' }],
  trainer: ['sneaker', { mode: 'fitXH' }],
  loafers: ['shoe', { mode: 'fitXH' }],
  oxford: ['shoe', { mode: 'fitXH' }],
  sandal: ['shoe', { mode: 'fitXH' }],
  boots: ['shoe', { mode: 'fitXH' }],
  loafer: ['shoe', { mode: 'fitXH' }],
  kidsshoe: ['shoe', { mode: 'fitXH' }],
  necklace: ['wristwatch', { mode: 'contain' }],
  cufflinks: ['wristwatch', { mode: 'contain' }],
  bangle: ['wristwatch', { mode: 'contain' }],
  croissant: ['croissant_1k', { mode: 'contain' }],
  baguette: ['crusty-bread-loaf', { mode: 'stretch' }],     // 긴 바게트 모양으로 길게 늘인 크러스티 로프
  sourdough: ['crusty-bread-loaf', { mode: 'fitXH' }],
  tart: ['apple-pie', { mode: 'fitXH' }],
  muffin: ['cheesecake-slice', { mode: 'fitXH', maxD: 0.1 }],
  cake: ['strawberry-layer-cake', { mode: 'contain' }],
  pasta: ['pasta-plate', { mode: 'contain' }],
  risotto: ['pasta-plate', { mode: 'contain' }],
  sushi_set: ['sushi-set', { mode: 'contain' }],
  sashimi: ['sushi-set', { mode: 'contain' }],
  ramen: ['ramen-bowl', { mode: 'contain' }],
  udon: ['ramen-bowl', { mode: 'contain' }],
  wine: ['green-wine-bottle', { mode: 'height', maxW: 0.13, maxD: 0.13 }],
  sparkling: ['new-year-champagne-bottle', { mode: 'height', maxW: 0.13, maxD: 0.13 }],
  gift_set: ['gold-gift-box', { mode: 'contain' }],
  /* ── 2차 교체: 3F 리빙 · 주방 · 가전 · 가구 · 오브제 ── */
  lamp: ['modern-floor-lamp', { mode: 'height', maxW: 0.26, maxD: 0.26 }],
  candle: ['glass-candle-jar', { mode: 'contain' }],
  diffuser: ['reed-diffuser', { mode: 'contain' }],
  vase: ['ceramic_vase_01_1k', { mode: 'contain' }],
  planter: ['large-terracotta-plant-pot', { mode: 'contain' }],
  linen_cushion: ['throw_pillows_01_1k', { mode: 'contain' }],
  tv: ['flat-screen-tv', { mode: 'stretch' }],
  fridge: ['double-door-refrigerator', { mode: 'contain' }],
  washer: ['front-load-washing-machine', { mode: 'contain' }],
  purifier: ['tower-air-purifier', { mode: 'contain' }],
  aircon: ['wall-air-conditioner', { mode: 'contain' }],
  speaker: ['portable-speaker', { mode: 'contain' }],
  sofa: ['beige-three-seat-sofa', { mode: 'contain' }],
  armchair: ['armchair_01_1k', { mode: 'contain' }],
  dtable: ['wooden_table_01_1k', { mode: 'contain' }],
  nightstand: ['side_table_01_1k', { mode: 'contain' }],
  pot_set: ['ceramic_pot_1k', { mode: 'contain' }],
  // 본차이나 식기 = 컵·소서(높이 비율이 맞아 선반에서 또렷) · 머그 4종 = 티 세트(주전자+컵)
  tableware: ['tea-cup-and-saucer', { mode: 'contain' }],
  mug: ['tea_set_01_1k', { mode: 'contain' }],
  /* ── 2차 교체: 4F 도서 · 컬처 · 키즈 ── */
  novel: ['composition-notebook', { mode: 'contain' }],
  artbook: ['hardcover-book', { mode: 'stretch' }],
  poetry: ['composition-notebook', { mode: 'contain' }],
  travelguide: ['composition-notebook', { mode: 'contain' }],
  planner: ['composition-notebook', { mode: 'contain' }],
  notebook: ['composition-notebook', { mode: 'contain' }],
  fountainpen: ['ballpoint-pen', { mode: 'contain' }],
  plush: ['plush-teddy-bear-white', { mode: 'contain' }],
  boardgame: ['wooden-chess-set', { mode: 'contain' }],
  kidcap: ['black-baseball-cap', { mode: 'contain' }],
  /* ── 2차 교체: B1 잔여 식품 · 델리 ── */
  milk: ['milk-carton', { mode: 'contain' }],
  eggs: ['egg-carton', { mode: 'contain' }],
  salad: ['grab3d-salad-bowl', { mode: 'contain' }],
  pretzel: ['sesame-bagel', { mode: 'contain' }],
};
for (const p of PRODUCTS) {
  const m = PRODUCT_GLB[p.id];
  if (!m) continue;
  p.glbKey = m[0];
  p.glbFit = m[1];
  // 로드 전에도 칸 간격 계산에 쓸 실제 정규화 크기(템플릿 로드 후에도 동일 값)
  p.glbEffSize = glbEffectiveSize(m[0], p.size, m[1]);
}
export function productEffSize(p) {
  return (p && p.glbEffSize) || (p && p.size) || [0.1, 0.1, 0.1];
}

export const BRANDS = [
  { id: 'lumiere', name: 'LUMIÈRE', kor: '루미에르', zone: 'starter', pt: 0, desc: '스킨케어 · 프래그런스', color: '#b08d57', products: ['handcream', 'lipbalm', 'perfume', 'cleanser', 'sunessence'] },
  { id: 'botanic', name: 'BOTANIC LAB', kor: '보타닉 랩', zone: 'starter', pt: 10, desc: '헤어 · 바디 케어', color: '#7a8a3a', products: ['haircare', 'bodymist', 'shampoo', 'bodycream'] },
  { id: 'chic', name: 'CHANELLA', kor: '샤넬라', zone: 'starter', pt: 18, desc: '기능성 색조 · 향수', color: '#b05a68', products: ['makeup_cushion', 'lipstick', 'palette', 'mascara'] },

  { id: 'atelier', name: 'DIORR', kor: '디오르', zone: 'fashion', pt: 15, desc: '여성복 · 오트쿠튀르', color: '#8a5a34', products: ['coat', 'dress', 'scarf', 'fedora', 'gloves'] },
  { id: 'maisonH', name: 'LOI VUITTON', kor: '로이비통', zone: 'fashion', pt: 35, desc: '남성복 · 트렁크 · 명품', color: '#2b3444', products: ['suit', 'shoulderbag', 'loafers', 'wallet', 'cufflinks'] },
  { id: 'ode', name: 'CELINNE', kor: '셀리느', zone: 'fashion', pt: 20, desc: '가방 · 슈즈 · 주얼리', color: '#3a2a20', products: ['bag', 'heels', 'necklace', 'cardholder', 'bangle'] },
  { id: 'urban', name: 'GOCCI', kor: '고찌', zone: 'fashion', pt: 22, desc: '데님 · 스니커즈 · 캐주얼', color: '#3a4a6a', products: ['denim', 'sneakers', 'duffel', 'kidsshoe', 'sweatshirt', 'crossbody'] },

  { id: 'cafe', name: 'CAFÉ NOIR', kor: '카페 누아르', zone: 'food', pt: 12, desc: '스페셜티 커피 · 디저트', color: '#4a3524', products: ['americano', 'croissant', 'cake', 'flatwhite', 'cookie'] },
  { id: 'trattoria', name: 'TRATTORIA 9', kor: '트라토리아 나인', zone: 'food', pt: 25, desc: '생면 파스타 · 양식', color: '#7c6a3a', products: ['pasta', 'risotto', 'lasagna', 'tiramisu'] },
  { id: 'greenmarket', name: 'GREEN MARKET', kor: '그린 마켓', zone: 'food', pt: 28, desc: '신선식품 · 정육', color: '#4a6a2a', products: ['fruit_set', 'hanwoo', 'veggie_box', 'salmon', 'mushroom'] },
  { id: 'maisongift', name: 'MAISON GIFT', kor: '메종 기프트', zone: 'food', pt: 32, desc: '명절 · 프리미엄 선물세트', color: '#6a1f24', products: ['gift_set', 'wine', 'tea_set', 'honeyset', 'sparkling'] },

  { id: 'mode', name: 'MODE M', kor: '모드 엠', zone: 'floor2', floor: 1, pt: 16, desc: '여성복 · 시즌 컬렉션', color: '#b08d57', products: ['blouse', 'skirt', 'boots', 'cardigan', 'tote'] },
  { id: 'street', name: 'STREET 9', kor: '스트리트 나인', zone: 'floor2', floor: 1, pt: 20, desc: '스트리트 · 아우터', color: '#2a2a2e', products: ['hoodie', 'puffer', 'ballcap', 'cargo', 'beanie'] },
  { id: 'sport', name: 'SPORTX', kor: '스포츠엑스', zone: 'floor2', floor: 1, pt: 24, desc: '러닝 · 요가 · 스포츠', color: '#3a8a6a', products: ['trainer', 'leggings', 'sportbag', 'windbreaker', 'bottle'] },
  { id: 'shoebox', name: 'SHOE BOX', kor: '슈박스', zone: 'floor2', floor: 1, pt: 28, desc: '슈즈 · 레더 액세서리', color: '#6a5140', products: ['oxford', 'sandal', 'belt', 'loafer', 'carekit'] },

  { id: 'maisonL', name: 'SAINT LOREN', kor: '생로렌', zone: 'floor3', floor: 3, pt: 30, desc: '조명 · 홈프래그런스 라인', color: '#a8842f', products: ['lamp', 'candle', 'diffuser', 'roomspray', 'photoframe'] },
  { id: 'terra', name: 'TERRA', kor: '테라', zone: 'floor3', floor: 3, pt: 22, desc: '세라믹 · 패브릭 오브제', color: '#8a7a5a', products: ['vase', 'throw', 'rug', 'planter', 'linen_cushion'] },
  { id: 'techno', name: 'TECHNO', kor: '테크노', zone: 'floor3', floor: 3, pt: 45, desc: '생활가전 · TV · 냉장고', color: '#3a3a40', products: ['tv', 'fridge', 'washer', 'purifier', 'speaker', 'aircon'] },
  { id: 'form', name: 'FORM', kor: '폼', zone: 'floor3', floor: 3, pt: 38, desc: '가구 · 침구', color: '#6a4a2a', products: ['sofa', 'dtable', 'bedding', 'armchair', 'nightstand'] },
  { id: 'kitchen', name: 'KITCHEN LAB', kor: '키친 랩', zone: 'floor3', floor: 3, pt: 26, desc: '주방용품 · 테이블웨어', color: '#5a5a60', products: ['pot_set', 'tableware', 'knife', 'mug'] },

  { id: 'pageone', name: 'PAGE ONE', kor: '페이지 원', zone: 'floor4', floor: 4, pt: 18, desc: '도서 · 아트북 · 매거진', color: '#8a2a34', products: ['novel', 'artbook', 'magazine', 'poetry', 'travelguide'] },
  { id: 'toybox', name: 'TOY BOX', kor: '토이박스', zone: 'floor4', floor: 4, pt: 22, desc: '피규어 · 보드게임 · 인형', color: '#d97a3a', products: ['figure', 'boardgame', 'plush', 'puzzle', 'diecast'] },
  { id: 'mono', name: 'MONO STATIONERY', kor: '모노 문구', zone: 'floor4', floor: 4, pt: 15, desc: '노트 · 만년필 · 다꾸', color: '#8a5a8a', products: ['notebook', 'fountainpen', 'sticker', 'washi', 'planner'] },
  { id: 'little', name: 'LITTLE', kor: '리틀', zone: 'floor4', floor: 4, pt: 26, desc: '키즈 의류 · 백팩', color: '#e0a34d', products: ['kidtee', 'kidpants', 'kidbag', 'kidcap', 'kidsocks'] },

  { id: 'bakery', name: 'BOULANGERIE', kor: '불랑주리', zone: 'b1', floor: -1, pt: 14, desc: '당일 구움 빵 · 디저트', color: '#c98a4a', products: ['baguette', 'tart', 'sourdough', 'pretzel', 'muffin'] },
  { id: 'deli', name: 'DELI 9', kor: '델리 나인', zone: 'b1', floor: -1, pt: 18, desc: '샌드위치 · 샐러드', color: '#4a6a2a', products: ['sandwich', 'salad', 'wrap', 'soup'] },
  { id: 'grocer', name: 'FRESH GROCER', kor: '프레시 그로서', zone: 'b1', floor: -1, pt: 24, desc: '신선식품 · 유제품', color: '#3a6a8a', products: ['eggs', 'milk', 'cheese', 'yogurt', 'butter'] },
  { id: 'sushi', name: 'SUSHI KAI', kor: '스시 카이', zone: 'b1', floor: -1, pt: 30, desc: '초밥 · 라멘', color: '#c4442f', products: ['sushi_set', 'ramen', 'sashimi', 'udon'] },
];
export const BRAND_BY_ID = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
const DEPT = { starter: 'BEAUTY', fashion: 'LUXURY', food: 'CAFE & DELI', floor2: 'FASHION', floor3: 'LIVING', floor4: 'CULTURE', b1: 'FOOD HALL' };
PRODUCTS.forEach((p) => {
  const b = BRAND_BY_ID[p.brand];
  p.brandName = b.name;
  p.dept = b.zone;
  p.deptName = DEPT[b.zone];
});

/* 부스 배치: face = 손님이 서는 쪽(정면) */
/* 부스 한 칸 = [전용 스톡 랙][진열 벽][전용 POS 카운터]
   cs = 카운터가 붙는 쪽(로컬 x 부호). 랙은 반대쪽 안쪽에 들어간다. */
PRODUCTS.forEach((p) => { p.boxPrice = Math.round(p.cost * p.qty); });

export const BOOTHS = [
  // ── 1F 뷰티관 — 서벽 부티크 3 (1구역 1브랜드 · 벽면 8칸 + 아일랜드 6칸)
  // 스타터(기본 해금) 구역 — 입구에서 바로 보이는 서남쪽 코너. 예전엔 북벽(z -17.5)에 있어
  //   새 게임 1F 가 텅 빈 것처럼 보였다(사용자 제보 2026-12-17).
  { id: 'bo_lum', brand: 'lumiere', kind: 'boutique', x: -8.60, z: 7.20, face: 'S', w: 5.6, d: 5.4, cs: -1,
    levels: [{ pid: 'handcream', y: 1.02, slots: 7 }, { pid: 'lipbalm', y: 1.62, slots: 7 }, { pid: 'perfume', y: 2.16, slots: 7 }],
    island: { pid: 'cleanser', slots: 8 } },
  { id: 'bo_botan', brand: 'botanic', kind: 'boutique', x: -14.65, z: -9.60, face: 'E', w: 5.6, d: 5.4, cs: 1,
    levels: [{ pid: 'haircare', y: 1.02, slots: 7 }, { pid: 'bodymist', y: 1.62, slots: 7 }, { pid: 'haircare', y: 2.16, slots: 7 }],
    island: { pid: 'bodycream', slots: 8 } },
  { id: 'bo_chic', brand: 'chic', kind: 'boutique', x: -14.65, z: -16.20, face: 'E', w: 5.6, d: 5.4, cs: 1,
    levels: [{ pid: 'makeup_cushion', y: 1.02, slots: 7 }, { pid: 'lipstick', y: 1.62, slots: 7 }, { pid: 'makeup_cushion', y: 2.16, slots: 7 }],
    island: { pid: 'mascara', slots: 8 } },

  // ── 1F 명품관 — 입구 동측 플래그십 1 + 북쪽 갤러리 3 (같은 부티크 프리팹 · 통로 더 넓게)
  { id: 'bo_atelier', brand: 'atelier', kind: 'boutique-lux', x: 7.97, z: 7.29, face: 'W', w: 5.6, d: 5.4, cs: 1,
    levels: [{ pid: 'coat', y: 1.02, slots: 7 }, { pid: 'dress', y: 1.62, slots: 7 }, { pid: 'scarf', y: 2.16, slots: 7 }],
    island: { pid: 'fedora', slots: 8 } },
  { id: 'bo_maisonH', brand: 'maisonH', kind: 'boutique-lux', x: 2.70, z: -17.50, face: 'S', w: 5.6, d: 5.4, cs: -1,
    levels: [{ pid: 'suit', y: 1.02, slots: 7 }, { pid: 'shoulderbag', y: 1.62, slots: 7 }, { pid: 'loafers', y: 2.16, slots: 7 }],
    island: { pid: 'wallet', slots: 8 } },
  { id: 'bo_ode', brand: 'ode', kind: 'boutique-lux', x: 10.80, z: -17.50, face: 'S', w: 5.6, d: 5.4, cs: -1,
    levels: [{ pid: 'bag', y: 1.02, slots: 7 }, { pid: 'heels', y: 1.62, slots: 7 }, { pid: 'necklace', y: 2.16, slots: 7 }],
    island: { pid: 'cardholder', slots: 8 } },
  { id: 'bo_urban', brand: 'urban', kind: 'boutique-lux', x: -5.40, z: -17.50, face: 'S', w: 5.6, d: 5.4, cs: 1,
    levels: [{ pid: 'denim', y: 1.02, slots: 7 }, { pid: 'sneakers', y: 1.62, slots: 7 }, { pid: 'duffel', y: 2.16, slots: 7 }],
    island: { pid: 'crossbody', slots: 8 } },

  // B1 푸드홀 — 외벽 둘레 배치 (가운데는 60% 식사 홀로 비운다)
  //   서벽 2 · 동벽 2 · 북벽 4
  // cs: -1 + counterSide: 1 → 창고(랙)만 반대쪽(북)으로 돌린다. 예전엔 창고가 엘리베이터 문 앞(z≈-2.7)을 막았다(d20)
  { id: 'bo_cafe', brand: 'cafe', kind: 'food', x: -17.00, z: -6.0, face: 'E', floor: -1, w: 4.2, d: 1.1, cs: -1, counterSide: 1,
    levels: [{ pid: 'americano', y: 1.12, slots: 8 }, { pid: 'croissant', y: 1.44, slots: 9 }, { pid: 'cake', y: 1.68, slots: 5 }] },
  { id: 'bo_trat', brand: 'trattoria', kind: 'food', x: -17.00, z: 1.6, face: 'E', floor: -1, w: 4.2, d: 1.1, cs: 1,
    levels: [{ pid: 'pasta', y: 1.12, slots: 7 }, { pid: 'risotto', y: 1.44, slots: 7 }] },
  { id: 'bo_green', brand: 'greenmarket', kind: 'food', x: 17.00, z: -6.0, face: 'W', floor: -1, w: 4.2, d: 1.1, cs: 1,
    levels: [{ pid: 'fruit_set', y: 1.12, slots: 5 }, { pid: 'hanwoo', y: 1.44, slots: 4 }, { pid: 'veggie_box', y: 1.68, slots: 5 }] },
  { id: 'bo_gift', brand: 'maisongift', kind: 'food', x: 17.00, z: -0.9, face: 'W', floor: -1, w: 4.2, d: 1.1, cs: 1,
    levels: [{ pid: 'gift_set', y: 1.12, slots: 4 }, { pid: 'wine', y: 1.44, slots: 6 }, { pid: 'tea_set', y: 1.68, slots: 5 }] },
  { id: 'bo_bakery', brand: 'bakery', kind: 'food', x: -12.60, z: -19.40, face: 'S', w: 4.0, d: 1.1, cs: 1, floor: -1,
    levels: [{ pid: 'baguette', y: 1.12, slots: 8 }, { pid: 'tart', y: 1.44, slots: 6 }, { pid: 'sourdough', y: 1.68, slots: 6 }] },
  { id: 'bo_deli', brand: 'deli', kind: 'food', x: -6.40, z: -19.40, face: 'S', w: 4.0, d: 1.1, cs: 1, floor: -1,
    levels: [{ pid: 'sandwich', y: 1.12, slots: 7 }, { pid: 'salad', y: 1.44, slots: 7 }] },
  { id: 'bo_grocer', brand: 'grocer', kind: 'food', x: -0.20, z: -19.40, face: 'S', w: 4.0, d: 1.1, cs: 1, floor: -1,
    levels: [{ pid: 'eggs', y: 1.12, slots: 8 }, { pid: 'milk', y: 1.44, slots: 8 }, { pid: 'cheese', y: 1.68, slots: 6 }] },
  { id: 'bo_sushi', brand: 'sushi', kind: 'food', x: 6.00, z: -19.40, face: 'S', w: 4.0, d: 1.1, cs: 1, floor: -1,
    levels: [{ pid: 'sushi_set', y: 1.12, slots: 5 }, { pid: 'ramen', y: 1.44, slots: 6 }] },

  // 2F 패션관 (북쪽 벽 부스 4)
  { id: 'bo_mode', brand: 'mode', kind: 'fashion', x: -11.60, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 1,
    levels: [{ pid: 'blouse', y: 1.05, slots: 7 }, { pid: 'skirt', y: 1.78, slots: 6 }, { pid: 'boots', y: 2.48, slots: 6 }] },
  { id: 'bo_street', brand: 'street', kind: 'fashion', x: -4.00, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 1,
    levels: [{ pid: 'hoodie', y: 1.05, slots: 7 }, { pid: 'puffer', y: 1.78, slots: 6 }, { pid: 'ballcap', y: 2.48, slots: 8 }] },
  { id: 'bo_sport', brand: 'sport', kind: 'fashion', x: 3.60, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 1,
    levels: [{ pid: 'trainer', y: 1.05, slots: 7 }, { pid: 'leggings', y: 1.78, slots: 7 }, { pid: 'sportbag', y: 2.48, slots: 6 }] },
  { id: 'bo_shoebox', brand: 'shoebox', kind: 'fashion', x: 11.20, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 1,
    levels: [{ pid: 'oxford', y: 1.05, slots: 7 }, { pid: 'sandal', y: 1.78, slots: 7 }, { pid: 'belt', y: 2.48, slots: 8 }] },

  // 3F 리빙·가전관 (북쪽 벽 부스 6)
  { id: 'bo_maison', brand: 'maisonL', kind: 'living', x: -14.00, z: -19.40, face: 'S', w: 2.9, d: 1.0, cs: 1, floor: 3,
    levels: [{ pid: 'lamp', y: 0.95, slots: 4 }, { pid: 'candle', y: 1.65, slots: 8 }, { pid: 'diffuser', y: 2.35, slots: 8 }] },
  { id: 'bo_terra', brand: 'terra', kind: 'living', x: -8.40, z: -19.40, face: 'S', w: 2.9, d: 1.0, cs: 1, floor: 3,
    levels: [{ pid: 'vase', y: 0.95, slots: 5 }, { pid: 'throw', y: 1.65, slots: 6 }, { pid: 'rug', y: 2.35, slots: 4 }] },
  { id: 'bo_techno', brand: 'techno', kind: 'living', x: -2.80, z: -19.40, face: 'S', w: 2.9, d: 1.0, cs: 1, floor: 3,
    levels: [{ pid: 'tv', y: 1.42, slots: 2 }, { pid: 'purifier', y: 0.42, slots: 3 }] },
  { id: 'bo_fridge', brand: 'techno', kind: 'living', x: 2.80, z: -19.40, face: 'S', w: 2.9, d: 1.0, cs: 1, floor: 3,
    levels: [{ pid: 'fridge', y: 0.12, slots: 2 }] },
  { id: 'bo_form', brand: 'form', kind: 'living', x: 8.40, z: -19.40, face: 'S', w: 2.9, d: 1.0, cs: 1, floor: 3,
    levels: [{ pid: 'sofa', y: 1.02, slots: 2 }, { pid: 'dtable', y: 1.72, slots: 2 }, { pid: 'bedding', y: 2.42, slots: 4 }] },
  { id: 'bo_kitchen', brand: 'kitchen', kind: 'living', x: 14.00, z: -19.40, face: 'S', w: 2.9, d: 1.0, cs: 1, floor: 3,
    levels: [{ pid: 'pot_set', y: 0.98, slots: 4 }, { pid: 'tableware', y: 1.68, slots: 6 }] },

  // 4F 컬처·키즈관 (북쪽 벽 부스 4)
  { id: 'bo_page', brand: 'pageone', kind: 'fashion', x: -12.60, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 4,
    levels: [{ pid: 'novel', y: 1.05, slots: 8 }, { pid: 'artbook', y: 1.72, slots: 5 }, { pid: 'magazine', y: 2.32, slots: 9 }] },
  { id: 'bo_toy', brand: 'toybox', kind: 'fashion', x: -4.20, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 4,
    levels: [{ pid: 'figure', y: 1.05, slots: 5 }, { pid: 'boardgame', y: 1.72, slots: 5 }, { pid: 'plush', y: 2.32, slots: 6 }] },
  { id: 'bo_mono', brand: 'mono', kind: 'fashion', x: 4.20, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 4,
    levels: [{ pid: 'notebook', y: 1.05, slots: 9 }, { pid: 'fountainpen', y: 1.72, slots: 6 }, { pid: 'sticker', y: 2.32, slots: 10 }] },
  { id: 'bo_little', brand: 'little', kind: 'fashion', x: 12.60, z: -19.40, face: 'S', w: 3.0, d: 1.0, cs: 1, floor: 4,
    levels: [{ pid: 'kidtee', y: 1.05, slots: 6 }, { pid: 'kidpants', y: 1.72, slots: 6 }, { pid: 'kidbag', y: 2.32, slots: 6 }] },
];
PRODUCTS.forEach((p) => {
  const b = BRAND_BY_ID[p.brand];
  p.zone = b.zone;
});

/* 2F 가구 · 휴게실 · 장식 */
export const DECOR = [
  { id: 'chandelier', name: '로비 샹들리에', price: 15000, kind: 'chandelier', zone: 'lobby', x: 0.81, z: 16.88, y: 3.9, desc: '황동 샹들리에 · 고급도 +2', prestige: 2 },
  { id: 'plant1', name: '대형 화분 (로비)', price: 4000, kind: 'plant', zone: 'lobby', x: 16.2, z: 11.61, y: 0, desc: '로비 대형 화분 · 고급도 +1', prestige: 1 },
  { id: 'plant2', name: '대형 화분 (코너)', price: 4000, kind: 'plant', zone: 'lobby', x: 11.34, z: 14.18, y: 0, desc: '코너 대형 화분 · 고급도 +1', prestige: 1 },
  { id: 'signboard', name: '안내 사인보드', price: 5000, kind: 'signboard', zone: 'lobby', x: 8.37, z: 18.77, y: 0, desc: '층별 안내 사인 · 고급도 +1', prestige: 1 },
  { id: 'mannequin1', name: '디스플레이 마네킹', price: 9000, kind: 'mannequin', zone: 'fashion', x: 6.21, z: 14.58, y: 0, desc: '패션관 마네킹 · 고급도 +2', prestige: 2, requires: 'fashion' },
  { id: 'mannequin2', name: '디스플레이 마네킹', price: 9000, kind: 'mannequin', zone: 'fashion', x: 2.16, z: 8.64, y: 0, desc: '패션관 마네킹 · 고급도 +2', prestige: 2, requires: 'fashion' },
  { id: 'plant3', name: '대형 화분 (2F)', price: 5000, kind: 'plant', zone: 'floor2', x: 15.12, z: -1.35, y: 4.0, desc: '2F 대형 화분 · 고급도 +1', prestige: 1, requires: 'floor2' },
];

export const CCTV_SPOTS = [
  { id: 'cctv1', zone: 'lobby', label: '로비', x: -3.24, z: 19.58, y: 3.5, yaw: 0.6 },
  { id: 'cctv2', zone: 'starter', label: '뷰티 코너', x: -5.13, z: 12.96, y: 3.5, yaw: -2.5 },
  { id: 'cctv3', zone: 'fashion', label: '명품관', x: 0.27, z: 17.01, y: 3.5, yaw: 2.6 },
  { id: 'cctv4', zone: 'food', label: '푸드코트', x: 2.97, z: -0.54, y: 3.6, yaw: 3.7 },
  { id: 'cctv5', zone: 'floor2', label: '2F 리빙관', x: 1.62, z: 1.35, y: 7.2, yaw: 3.7 },
];

export const CCTV_PRICE = 12000;

export const POPUPS = [
  { id: 'dessert', name: 'SUGAR & SALT', kor: '수제 디저트 팝업', deposit: 30000, days: 3, daily: 12000, bonus: 0.08, traffic: 0.22, pt: 1, color: '#c46a7a', desc: '마카롱 · 케이크 · 한정 디저트' },
  { id: 'goods', name: 'MOMO STORE', kor: '캐릭터 굿즈 팝업', deposit: 45000, days: 3, daily: 18000, bonus: 0.10, traffic: 0.34, pt: 1, color: '#d99a3a', desc: '인형 · 키링 · 문구' },
  { id: 'street', name: 'RAW SEOUL', kor: '스트릿 패션 팝업', deposit: 60000, days: 3, daily: 25000, bonus: 0.12, traffic: 0.45, pt: 2, color: '#3a4a6a', desc: '한정 드롭 · 후드 · 캡' },
  { id: 'flower', name: 'FLORA', kor: '플라워 마켓 팝업', deposit: 35000, days: 2, daily: 14000, bonus: 0.09, traffic: 0.26, pt: 1, color: '#5a8a4a', desc: '시즌 부케 · 프리저브드' },
];
export const POPUP_SPOT = { x: -7.02, z: 18.70, w: 2.9, d: 1.8 };

/* ---------- 상품 메시 ---------- */
const atlasCache = new Map();
function atlas(p) {
  if (!atlasCache.has(p.id)) atlasCache.set(p.id, productAtlas(p));
  return atlasCache.get(p.id);
}
const wrapCache = new Map();
function wrapTex(p) {
  if (!wrapCache.has(p.id)) wrapCache.set(p.id, textureFrom(wrapCanvas(p), { wrap: THREE.ClampToEdgeWrapping }));
  return wrapCache.get(p.id);
}
const matCache = new Map();
function plain(color, rough = 0.55, metal = 0.05) {
  const k = color + '|' + rough + '|' + metal;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal }));
  return matCache.get(k);
}
function labelMat(p, rough = 0.6) {
  const k = 'lbl:' + p.id + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ map: atlas(p), roughness: rough, metalness: 0.02, envMapIntensity: 0.8 }));
  return matCache.get(k);
}
function boxUV(geo) {
  const uv = geo.attributes.uv;
  const order = ['+x', '-x', '+y', '-y', '+z', '-z'];
  for (let f = 0; f < 6; f++) {
    const labelled = order[f] === '+z';
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      const u = uv.getX(idx), v = uv.getY(idx);
      uv.setXY(idx, labelled ? u : 0.5, labelled ? 0.18 + v * 0.78 : 0.1);
    }
  }
  uv.needsUpdate = true;
}
function tagPlane(name, price, w = 0.18, h = 0.07) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#fbf7ec'; x.fillRect(0, 0, 256, 96);
  x.strokeStyle = '#c9a45c'; x.lineWidth = 3; x.strokeRect(4, 4, 248, 88);
  x.fillStyle = '#2a2620'; x.font = '600 30px "Pretendard",sans-serif'; x.fillText(name, 14, 40);
  x.fillStyle = '#8a6a2a'; x.font = '600 26px "Pretendard",sans-serif'; x.fillText('KRW ' + price.toLocaleString(), 14, 76);
  const t = textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide }));
}

export function buildItemMesh(p) {
  const root = new THREE.Group();
  root.userData.productId = p.id;
  root.name = 'item:' + p.id;
  const add = (m) => { m.castShadow = false; m.receiveShadow = false; root.add(m); return m; };
  const [w0, h0, d0] = p.size;

  switch (p.kind) {
    case 'smallbox': case 'wallet': {
      if (Math.abs(w0 - h0) < 0.015) {
        // 바디크림 — 둥근 단지 + 골드 뚜껑 + 라벨 밴드 (단순 정육면체 → 실제 화장품 단지)
        const r = w0 * 0.5, h = h0;
        const jar = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.93, h * 0.62, 20), plain(shadeHex(p.color, 0.98), 0.5, 0.02)));
        jar.position.y = h * 0.31;
        const band = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.01, r * 0.995, h * 0.26, 20), labelMat(p, 0.55)));
        band.position.y = h * 0.3;
        const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, h * 0.2, 20), plain(p.accent || '#b08d57', 0.24, 0.78)));
        lid.position.y = h * 0.73;
        const knob = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.95, h * 0.07, 20), plain(shadeHex(p.accent || '#b08d57', 1.15), 0.2, 0.85)));
        knob.position.y = h * 0.865;
        const tag = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.56, h * 0.24), labelMat(p, 0.8)));
        tag.position.set(0, h * 0.32, r * 0.99);
        break;
      }
      const g = new THREE.BoxGeometry(w0, h0, d0); boxUV(g);
      const m = add(new THREE.Mesh(g, labelMat(p, 0.5))); m.position.y = h0 / 2;
      break;
    }
    case 'tube': {
      // 핸드크림 등 짜는 튜브 — 캡(아래) + 납작한 튜브 몸통(라벨) + 주름 크림프(위)
      const r = w0 / 2, h = h0;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, h * 0.15, 14), plain(p.accent || '#b08d57', 0.35, 0.3)));
      cap.position.y = h * 0.075;
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.78, h * 0.76, 14), labelMat(p, 0.48)));
      body.scale.z = 0.62;
      body.position.y = h * 0.15 + h * 0.38;
      const crimp = add(new THREE.Mesh(new THREE.BoxGeometry(r * 1.62, h * 0.055, r * 1.08), plain(shadeHex(p.color, 0.9), 0.55)));
      crimp.position.y = h * 0.955;
      break;
    }
    case 'flacon': {
      // 향수 — 투명 유리병 + 내용액 + 앞면 라벨 + 골드 칼라 + 스프레이 노즐 + 캡
      const r = w0 / 2, h = h0;
      const glassMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color), roughness: 0.07, metalness: 0.12, transparent: true, opacity: 0.5, envMapIntensity: 1.8 });
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h * 0.64, w0 * 0.72), glassMat));
      body.position.y = h * 0.32;
      const liquid = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.84, h * 0.4, w0 * 0.56), new THREE.MeshStandardMaterial({ color: new THREE.Color(p.accent || p.color), roughness: 0.2, metalness: 0.08, transparent: true, opacity: 0.78 })));
      liquid.position.y = h * 0.24;
      const label = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.68, h * 0.3), labelMat(p, 0.7)));
      label.position.set(0, h * 0.35, w0 * 0.362);
      const collar = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.32, r * 0.38, h * 0.08, 12), plain(p.accent || '#c9a45c', 0.28, 0.8)));
      collar.position.y = h * 0.66;
      const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.26, h * 0.1, 10), plain('#d8dce0', 0.2, 0.65)));
      neck.position.y = h * 0.75;
      const nozzle = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.11, r * 0.15, h * 0.07, 8), plain(p.accent || '#c9a45c', 0.3, 0.7)));
      nozzle.position.y = h * 0.835;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, h * 0.16, 12), plain(shadeHex(p.accent || '#c9a45c', 0.9), 0.24, 0.72)));
      cap.position.y = h * 0.94;
      break;
    }
    case 'haircare': case 'bodymist': case 'wine': {
      const r = w0 / 2, h = h0;
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, h, 14), labelMat(p, 0.35)));
      body.position.y = h / 2;
      const shoulder = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r, h * 0.12, 14), plain(shadeHex(p.color, 0.9), 0.35)));
      shoulder.position.y = h + h * 0.05;
      const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.4, h * 0.12, 10), plain(p.accent, 0.35)));
      neck.position.y = h + h * 0.15;
      if (p.kind === 'bodymist') {
        const pump = add(new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, h * 0.05, r * 0.9), plain('#2a2a2e', 0.4)));
        pump.position.set(r * 0.2, h + h * 0.24, 0);
      } else if (p.kind === 'wine') {
        add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, h * 0.22, 14), plain('#6a1f24', 0.5))).position.set(0, h * 0.42, 0);
      }
      break;
    }
    case 'makeup': {
      const g = new THREE.CylinderGeometry(w0 / 2, w0 / 2, h0, 18);
      const m = add(new THREE.Mesh(g, labelMat(p, 0.3))); m.position.y = h0 / 2;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 / 2 * 1.02, w0 / 2 * 1.02, 0.008, 18), plain(p.accent, 0.25, 0.5)));
      lid.position.y = h0 + 0.004;
      break;
    }
    case 'lipstick': {
      // 립스틱 — 블랙 케이스 + 골드 링/슬리브 + 컬러 립 팁(사선)
      const r = w0 / 2, h = h0;
      const base = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, h * 0.5, 14), plain('#1f1f22', 0.3, 0.55)));
      base.position.y = h * 0.25;
      const ring = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.04, h * 0.06, 14), plain(p.accent || '#e8c98a', 0.2, 0.9)));
      ring.position.y = h * 0.52;
      const sleeve = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.92, h * 0.22, 14), plain(p.accent || '#e8c98a', 0.22, 0.88)));
      sleeve.position.y = h * 0.65;
      const tip = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.76, h * 0.22, 12), plain(p.color, 0.34, 0.08)));
      tip.position.y = h * 0.86;
      const slant = add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.62, 10, 6), plain(p.color, 0.32, 0.08)));
      slant.scale.set(1, 0.5, 1);
      slant.position.y = h * 0.97;
      break;
    }
    case 'bag': {
      // 명품 가방 — 슬림 세로형 바디 + 앞면 플랩 + 골드 버클/로고 + 가죽 손잡이·체인 스트랩 + 바닥 스터드
      const main = plain(p.color, 0.46, 0.06);
      const dark = plain(shadeHex(p.color, 0.76), 0.5, 0.08);
      const gold = plain(p.accent || '#c9a45c', 0.22, 0.92);
      const leather = plain(shadeHex(p.color, 0.62), 0.55, 0.05);
      const bodyW = Math.min(w0 * 0.7, h0 * 0.72), bodyH = h0 * 0.66, thick = d0 * 0.5;
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, thick), main));
      body.position.y = h0 * 0.34;
      // 옆판 보강 스트랩 (얇은 사다리꼴 실루엣)
      const side = add(new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.008, bodyH * 0.94, thick + 0.004), dark));
      side.position.y = h0 * 0.34;
      // 앞면 플랩(덮개)
      const flap = add(new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.99, bodyH * 0.46, 0.02), main));
      flap.position.set(0, h0 * 0.5, thick / 2 + 0.007);
      flap.rotation.x = 0.07;
      // 골드 버클/로고 잠금장치
      const buckle = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.14, w0 * 0.14, 0.014), gold));
      buckle.position.set(0, h0 * 0.45, thick / 2 + 0.024);
      const lock = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.06, w0 * 0.06, 0.018), dark));
      lock.position.set(0, h0 * 0.45, thick / 2 + 0.026);
      // 바닥 스터드 4개
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const stud = add(new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 4), gold));
        stud.position.set(sx * bodyW * 0.38, h0 * 0.02, sz * thick * 0.34);
      }
      // 가죽 손잡이 아치 2겹
      const handle = add(new THREE.Mesh(new THREE.TorusGeometry(bodyW * 0.27, 0.009, 6, 18, Math.PI), leather));
      handle.position.y = h0 * 0.67;
      const handle2 = add(new THREE.Mesh(new THREE.TorusGeometry(bodyW * 0.2, 0.006, 6, 16, Math.PI), leather));
      handle2.position.set(0, h0 * 0.67, 0.012);
      // 측면 체인 스트랩 (골드 링크 5개)
      for (let i = 0; i < 5; i++) {
        const link = add(new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0035, 5, 10), gold));
        link.position.set(bodyW / 2 + 0.008, h0 * (0.3 + i * 0.075), 0);
        link.rotation.y = Math.PI / 2;
      }
      break;
    }
    case 'fold': {
      // 개켜 놓은 의류 3겹 스택 — 접힌 단(둥근 주름) + 소매 접힘 + 종이/골드 밴드 + 상단 라벨 태그 (밑면 y=0)
      const layerH = h0 * 0.285;
      for (let i = 0; i < 3; i++) {
        const wI = w0 * (1 - i * 0.06), dI = d0 * (1 - i * 0.05);
        const m = add(new THREE.Mesh(new THREE.BoxGeometry(wI, layerH, dI), plain(i % 2 ? p.color : shadeHex(p.color, 0.88), 0.9)));
        m.position.y = layerH / 2 + i * layerH * 1.02;
        // 접힌 앞단 — 둥근 주름
        const fold = add(new THREE.Mesh(new THREE.CylinderGeometry(layerH * 0.5, layerH * 0.5, wI * 0.96, 10), plain(shadeHex(p.color, i % 2 ? 0.82 : 0.72), 0.9)));
        fold.rotation.z = Math.PI / 2; fold.position.set(0, m.position.y, dI / 2 - 0.004);
        // 위 겹으로 갈수록 살짝 틀어 자연스럽게
        m.rotation.y = (i % 2 ? 1 : -1) * 0.03;
      }
      // 접힌 소매 한 겹 (맨 위)
      const sleeve = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.5, layerH * 0.72, d0 * 0.52), plain(shadeHex(p.color, 1.1), 0.9)));
      sleeve.position.set(-w0 * 0.14, h0 * 0.88, 0.01); sleeve.rotation.y = 0.08;
      // 종이/골드 밴드 — 스택을 한 바퀴 두르는 띠
      const bandM = plain(p.accent || '#c9a45c', 0.6, 0.25);
      const bandTop = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.985, 0.008, d0 * 1.02), bandM)); bandTop.position.y = h0 * 0.985;
      for (const sz of [-1, 1]) { const b = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.985, h0 * 0.42, 0.008), bandM)); b.position.set(0, h0 * 0.62, sz * (d0 * 0.505)); }
      // 상단 행택(라벨) + 끈
      const tag = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.3, h0 * 0.16), labelMat(p, 0.85)));
      tag.position.set(w0 * 0.22, h0 * 1.02, d0 * 0.3); tag.rotation.x = -0.5;
      const string = add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, h0 * 0.18, 4), plain('#e8dcc0', 0.8))); string.position.set(w0 * 0.36, h0 * 0.97, d0 * 0.25); string.rotation.z = 0.6;
      break;
    }
    case 'glasses': {
      const frame = plain(p.color, 0.35, 0.3);
      const lens = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55 });
      for (const s of [-1, 1]) {
        const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 18), frame));
        rim.position.set(s * 0.036, 0.05, 0); rim.scale.set(1.2, 1, 1);
        const l = add(new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), lens));
        l.position.set(s * 0.036, 0.05, -0.002); l.scale.set(1.2, 1, 1);
      }
      const bridge = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.005, 0.005), frame)); bridge.position.y = 0.06;
      for (const s of [-1, 1]) {
        const temple = add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.005, 0.006), frame));
        temple.position.set(s * 0.095, 0.057, -0.03); temple.rotation.y = s * 0.35;
      }
      break;
    }
    case 'cup': {
      const r = w0 / 2, h = h0;
      const cup = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 0.78, h * 0.86, 16), labelMat(p, 0.45)));
      cup.position.y = h * 0.43;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, h * 0.09, 16), plain('#4a3524', 0.4)));
      lid.position.y = h * 0.9;
      const straw = add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, h * 0.34, 6), plain('#e8c98a', 0.5)));
      straw.position.set(0, h * 1.05, 0);
      break;
    }
    case 'pastry': {
      const sh = plain(p.color, 0.72), sh2 = plain(shadeHex(p.color, 1.12), 0.66);
      const arc = add(new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.026, 8, 16, Math.PI * 0.92), sh));
      arc.rotation.x = Math.PI / 2; arc.position.y = 0.045;
      const arc2 = add(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 16, Math.PI * 0.9), sh2));
      arc2.rotation.x = Math.PI / 2; arc2.position.y = 0.062;
      break;
    }
    case 'plate': {
      // 2026-12-19: 노란 납작 원판+초록 점 하나가 '음식'으로 안 보이던 문제 — 볼 접시 + 봉긋한 더미 + 토핑·허브
      //   (리조또·파스타·라멘·라자냐·수프·샐러드·초밥·사시미·우동 공용 · 더미는 상품 대표색 p.color, 토핑은 p.accent)
      const r = w0 / 2;
      const plate = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.02, 24), plain('#f4efe2', 0.42)));
      plate.position.y = 0.01;
      const rim = add(new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, 0.008, 6, 24), plain('#e3dccb', 0.4)));
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.02;
      const mound = add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.76, 16, 10), plain(p.color || '#e0a34d', 0.62)));
      mound.scale.set(1, 0.42, 1); mound.position.y = 0.022;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.07 + 0.5, rr = r * (0.16 + 0.30 * (((i * 5) % 3) / 2));
        const bit = add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.13, 8, 6), plain(p.accent || '#8a6a3a', 0.5)));
        bit.position.set(Math.cos(a) * rr, 0.026 + r * 0.33 - rr * 0.2, Math.sin(a) * rr);
        bit.scale.y = 0.75;
      }
      for (const [hx, hz] of [[r * 0.10, r * 0.06], [-r * 0.14, -r * 0.06]]) {
        const leaf = add(new THREE.Mesh(new THREE.ConeGeometry(r * 0.085, r * 0.16, 5), plain('#4f8a3c', 0.8)));
        leaf.position.set(hx, 0.03 + r * 0.38, hz); leaf.rotation.z = hx > 0 ? -0.55 : 0.55;
      }
      break;
    }
    case 'cake': {
      // 2단 시트 + 크림 아이싱 + 딸기/베리/초콜릿 토핑 — 밑면 y=0, 윗면 ≤ h0
      const r = w0 / 2, H = h0;
      const sponge = plain('#e9c98f', 0.78), sponge2 = plain('#7a4a2a', 0.7), creamM = plain('#fbf4ec', 0.55), iceM = plain(p.color || '#f7e6e6', 0.5);
      const base = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, H * 0.26, 22), sponge)); base.position.y = H * 0.13;
      const midCream = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, H * 0.1, 22), creamM)); midCream.position.y = H * 0.31;
      const base2 = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, H * 0.2, 22), sponge2)); base2.position.y = H * 0.46;
      const icing = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.0, H * 0.14, 22), iceM)); icing.position.y = H * 0.63;
      const topCream = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.9, H * 0.08, 22), creamM)); topCream.position.y = H * 0.74;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const berry = add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.17, 8, 6), plain('#c4442f', 0.5)));
        berry.position.set(Math.cos(a) * r * 0.55, H * 0.84, Math.sin(a) * r * 0.55);
        const leaf = add(new THREE.Mesh(new THREE.ConeGeometry(r * 0.07, r * 0.09, 5), plain('#4f8a3c', 0.8))); leaf.position.set(Math.cos(a) * r * 0.55, H * 0.92, Math.sin(a) * r * 0.55);
      }
      const choc = add(new THREE.Mesh(new THREE.BoxGeometry(r * 0.26, H * 0.07, r * 0.14), plain('#5a3a2a', 0.5))); choc.position.set(0, H * 0.83, 0); choc.rotation.y = 0.5;
      break;
    }
    case 'crate': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.7, d0), plain('#b08a5a', 0.85)));
      body.position.y = h0 * 0.35;
      const rim = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 1.02, h0 * 0.12, d0 * 1.02), plain('#8a6a40', 0.8)));
      rim.position.y = h0 * 0.72;
      const cols = ['#d94b3a', '#7fb24a', '#e8c25a'];
      for (let i = 0; i < 6; i++) {
        const f = add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), plain(cols[i % 3], 0.6)));
        f.position.set(-w0 * 0.3 + (i % 3) * w0 * 0.3, h0 * 0.78, -d0 * 0.2 + Math.floor(i / 3) * d0 * 0.35);
      }
      break;
    }
    case 'meat': {
      const tray = add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.016, d0), plain('#e8e8e4', 0.4)));
      tray.position.y = 0.008;
      const meat = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, 0.04, d0 * 0.78), plain('#8a2a2a', 0.55)));
      meat.position.y = 0.036;
      const fat = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, 0.012, d0 * 0.1), plain('#e8d6c0', 0.6)));
      fat.position.y = 0.06;
      break;
    }
    case 'gift': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.8, d0), plain(p.color, 0.7)));
      body.position.y = h0 * 0.4;
      add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.12, h0 * 0.82, d0 * 1.01), plain(p.accent, 0.4, 0.4))).position.y = h0 * 0.4;
      add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 1.01, h0 * 0.82, d0 * 0.12), plain(p.accent, 0.4, 0.4))).position.y = h0 * 0.4;
      const bow = add(new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), plain(p.accent, 0.4, 0.4)));
      bow.rotation.x = Math.PI / 2; bow.position.y = h0 * 0.84;
      break;
    }
    case 'garment': {
      // 행거에 걸린 의상 — 소매·넥라인·프린트가 구분되게, 옆 칸과 붙지 않게 폭을 줄인다
      const metal = plain('#b0aaa0', 0.3, 0.8);
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, w0 * 0.62, 8), metal));
      pole.rotation.z = Math.PI / 2; pole.position.y = h0 * 0.99;
      const hook = add(new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0035, 5, 10, Math.PI), metal));
      hook.position.y = h0 * 1.03;
      const clothW = w0 * 0.62;
      // 몸판 (어깨→밑단으로 살짝 퍼지는 원통)
      const cloth = add(new THREE.Mesh(new THREE.CylinderGeometry(clothW * 0.34, clothW * 0.46, h0 * 0.78, 12, 1, true), plain(p.color, 0.85)));
      cloth.material.side = THREE.DoubleSide; cloth.position.y = h0 * 0.52; cloth.scale.z = 0.5;
      // 어깨선 + 넥라인
      const shoulder = add(new THREE.Mesh(new THREE.BoxGeometry(clothW * 0.86, h0 * 0.05, 0.028), plain(shadeHex(p.color, 0.92), 0.82)));
      shoulder.position.y = h0 * 0.94;
      const collar = add(new THREE.Mesh(new THREE.TorusGeometry(clothW * 0.15, 0.008, 6, 14, Math.PI), plain(shadeHex(p.color, 0.8), 0.8)));
      collar.rotation.x = Math.PI / 2; collar.position.set(0, h0 * 0.97, 0);
      // 소매 두 개 (아래로 떨어지는 실루엣)
      for (const sx of [-1, 1]) {
        const sleeve = add(new THREE.Mesh(new THREE.CylinderGeometry(clothW * 0.11, clothW * 0.13, h0 * 0.42, 8), plain(shadeHex(p.color, 0.96), 0.85)));
        sleeve.position.set(sx * clothW * 0.42, h0 * 0.74, 0); sleeve.rotation.z = sx * 0.16;
      }
      // 프린트/라벨
      const print = add(new THREE.Mesh(new THREE.PlaneGeometry(clothW * 0.34, h0 * 0.16), labelMat(p, 0.85)));
      print.position.set(0, h0 * 0.62, clothW * 0.24);
      break;
    }
    case 'shoe': {
      // 러닝화 — 두툼한 쿠셔닝 미드솔 + 라버 아웃솔 + 둥근 토박스 + 힐컵 + 텅/칼라 + 끈 + 옆 스트라이프 (발끝 +x, 밑면 y=0)
      const L = w0, Wd = d0, H = h0;
      const white = plain(shadeHex(p.color, 1.03), 0.55), midM = plain('#eeece4', 0.6), dark = plain('#2b2d30', 0.55);
      const bodyM = plain(p.color, 0.62, 0.03), accM = plain(p.accent || '#3a8a6a', 0.5), laceM = plain('#f6f4ee', 0.75);
      const out = add(new THREE.Mesh(new THREE.BoxGeometry(L, 0.014, Wd * 0.98), dark)); out.position.y = 0.007;
      const mid = add(new THREE.Mesh(new THREE.BoxGeometry(L * 0.98, 0.036, Wd), midM)); mid.position.set(0, 0.03, 0);
      const heelMid = add(new THREE.Mesh(new THREE.SphereGeometry(Wd * 0.5, 10, 8), midM)); heelMid.scale.set(0.7, 0.46, 1); heelMid.position.set(-L * 0.42, 0.04, 0);
      const toeBump = add(new THREE.Mesh(new THREE.SphereGeometry(Wd * 0.48, 10, 8), midM)); toeBump.scale.set(1.25, 0.5, 1); toeBump.position.set(L * 0.4, 0.038, 0);
      // 어퍼(발등) + 토박스 + 힐컵
      const upper = add(new THREE.Mesh(new THREE.BoxGeometry(L * 0.62, H * 0.62, Wd * 0.86), bodyM)); upper.position.set(-L * 0.08, 0.05 + H * 0.3, 0);
      const toe = add(new THREE.Mesh(new THREE.SphereGeometry(Wd * 0.48, 12, 8), white)); toe.scale.set(1.5, 0.72, 0.98); toe.position.set(L * 0.29, 0.05 + H * 0.24, 0);
      const heelCup = add(new THREE.Mesh(new THREE.BoxGeometry(L * 0.2, H * 0.56, Wd * 0.88), accM)); heelCup.position.set(-L * 0.36, 0.052 + H * 0.32, 0);
      const heelBack = add(new THREE.Mesh(new THREE.SphereGeometry(Wd * 0.46, 10, 8), bodyM)); heelBack.scale.set(0.6, 0.9, 0.98); heelBack.position.set(-L * 0.44, 0.05 + H * 0.3, 0);
      // 칼라(발목 패딩) + 텅 + 끈 3줄 + 풀탭
      const collar = add(new THREE.Mesh(new THREE.TorusGeometry(Wd * 0.34, Wd * 0.1, 6, 14), bodyM)); collar.rotation.x = Math.PI / 2; collar.scale.set(1.25, 1, 0.7); collar.position.set(-L * 0.08, 0.05 + H * 0.62, 0);
      const tongue = add(new THREE.Mesh(new THREE.BoxGeometry(L * 0.26, 0.016, Wd * 0.56), white)); tongue.position.set(L * 0.03, 0.05 + H * 0.55, 0); tongue.rotation.z = -0.42;
      for (let i = 0; i < 3; i++) { const lace = add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, Wd * 0.62), laceM)); lace.position.set(-L * 0.04 + i * L * 0.075, 0.05 + H * 0.62 - i * 0.004, 0); lace.rotation.z = -0.42; }
      for (const sz of [-1, 1]) { const stripe = add(new THREE.Mesh(new THREE.BoxGeometry(L * 0.34, 0.016, 0.008), accM)); stripe.position.set(-L * 0.06, 0.05 + H * 0.3, sz * (Wd * 0.44)); stripe.rotation.z = 0.32; }
      const tab = add(new THREE.Mesh(new THREE.BoxGeometry(0.012, H * 0.26, 0.022), accM)); tab.position.set(-L * 0.47, 0.05 + H * 0.66, 0);
      break;
    }
    case 'jewel': {
      const bust = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.1, 12), plain('#e8e2d6', 0.5)));
      bust.position.y = 0.05;
      const neck = add(new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 5, 16), plain('#c9a45c', 0.25, 0.9)));
      neck.rotation.x = Math.PI / 2; neck.position.y = 0.1;
      const pend = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.018), plain('#f0dda8', 0.2, 0.9)));
      pend.position.y = 0.07;
      break;
    }
    case 'diffuser': {
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 / 2, w0 / 2 * 0.9, h0 * 0.6, 14), plain(p.color, 0.3)));
      body.position.y = h0 * 0.3;
      add(new THREE.Mesh(new THREE.CylinderGeometry(w0 / 2 * 0.35, w0 / 2 * 0.35, h0 * 0.1, 10), plain(p.accent, 0.4))).position.y = h0 * 0.64;
      for (let i = 0; i < 5; i++) {
        const stick = add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, h0 * 0.5, 4), plain('#c8b48a', 0.8)));
        const a = (i / 5) * Math.PI * 2;
        stick.position.set(Math.cos(a) * 0.01, h0 * 0.85, Math.sin(a) * 0.01);
        stick.rotation.set(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
      }
      break;
    }
    case 'rug': {
      const roll = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w0 * 0.9, 16), plain(p.color, 0.9)));
      roll.rotation.z = Math.PI / 2; roll.position.y = 0.06;
      const edge = add(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 5, 16), plain(p.accent, 0.85)));
      edge.position.set(w0 * 0.45, 0.06, 0);
      break;
    }
    case 'tv': {
      const frame = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain('#15171a', 0.35, 0.4)));
      frame.position.y = h0 / 2;
      const scr = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.94, h0 * 0.88), new THREE.MeshStandardMaterial({ color: 0x1a2a3a, emissive: 0x1a3a5a, emissiveIntensity: 0.5, roughness: 0.2 })));
      scr.position.set(0, h0 / 2, d0 / 2 + 0.002);
      const stand = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.12), plain('#2a2a2e', 0.4, 0.5)));
      stand.position.y = 0.02;
      break;
    }
    case 'fridge': {
      // 4도어 프렌치도어 냉장고 — 도어 분할 홈·포켓 핸들·전면 디스플레이·받침대.
      //   진열대에서 상품이 180° 돌아 서므로 앞·뒤 양면에 같은 디테일을 둔다.
      const bodyCol = shadeHex(p.color, 0.97);
      const faceM = plain(shadeHex(bodyCol, 1.03), 0.3, 0.3);
      const darkM = plain('#2a2d33', 0.45, 0.5);
      const steelM = plain('#b8bcc2', 0.25, 0.85);
      const glowM = new THREE.MeshStandardMaterial({ color: 0x8ff2ff, emissive: 0x2ac8e8, emissiveIntensity: 0.9, roughness: 0.3 });
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(bodyCol, 0.42, 0.3)));
      body.position.y = h0 / 2;
      add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.96, 0.04, d0 * 0.98), darkM)).position.set(0, 0.02, 0);
      for (const zs of [1, -1]) {
        const zf = zs * (d0 / 2);
        // 4분할 도어 패널
        const pw = w0 / 2 - 0.018, ph = h0 / 2 - 0.02;
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            add(new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.014), faceM)).position.set(sx * (w0 / 4), h0 / 2 + sy * (h0 / 4), zf + zs * 0.012);
          }
        }
        // 가운데 세로 홈 · 가로 홈 (어두운 틈)
        add(new THREE.Mesh(new THREE.BoxGeometry(0.03, h0 * 0.99, 0.016), darkM)).position.set(0, h0 / 2, zf + zs * 0.016);
        add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.99, 0.03, 0.016), darkM)).position.set(0, h0 / 2, zf + zs * 0.016);
        // 매립형 포켓 핸들 + 메탈 바 (가운데 기둥 양옆)
        for (const sx of [-1, 1]) {
          add(new THREE.Mesh(new THREE.BoxGeometry(0.03, h0 * 0.4, 0.012), darkM)).position.set(sx * 0.065, h0 * 0.64, zf + zs * 0.02);
          add(new THREE.Mesh(new THREE.BoxGeometry(0.016, h0 * 0.34, 0.02), steelM)).position.set(sx * 0.065, h0 * 0.64, zf + zs * 0.032);
        }
        // 전면 디지털 온도 패널 + 청록 표시
        add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.36, h0 * 0.07, 0.012), new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.3, metalness: 0.4 }))).position.set(0, h0 * 0.88, zf + zs * 0.022);
        add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.22, h0 * 0.028, 0.006), glowM)).position.set(0, h0 * 0.88, zf + zs * 0.03);
        // 상단 브랜드 로고 바 + 하단 황동 트림
        add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.22, h0 * 0.016, 0.008), steelM)).position.set(-w0 * 0.26, h0 * 0.96, zf + zs * 0.022);
        add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.94, 0.022, 0.012), steelM)).position.set(0, h0 * 0.02, zf + zs * 0.018);
      }
      break;
    }
    case 'washer': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.4, 0.3)));
      body.position.y = h0 / 2;
      const door = add(new THREE.Mesh(new THREE.TorusGeometry(d0 * 0.28, 0.02, 8, 20), plain('#3a3a40', 0.3, 0.6)));
      door.position.set(0, h0 * 0.5, d0 / 2 + 0.005);
      const glass = add(new THREE.Mesh(new THREE.CircleGeometry(d0 * 0.26, 20), new THREE.MeshStandardMaterial({ color: 0x3a4a5a, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.8 })));
      glass.position.set(0, h0 * 0.5, d0 / 2 - 0.001);
      break;
    }
    case 'purifier': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.4, 0.2)));
      body.position.y = h0 / 2;
      const vent = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, h0 * 0.3, 0.006), plain('#9ab0c4', 0.6)));
      vent.position.set(0, h0 * 0.78, d0 / 2 + 0.003);
      break;
    }
    case 'sofa': {
      const base = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.3, d0), plain(p.color, 0.7)));
      base.position.y = h0 * 0.22;
      const back = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.5, d0 * 0.18), plain(p.color, 0.7)));
      back.position.set(0, h0 * 0.52, -d0 * 0.42);
      for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.1, h0 * 0.32, d0), plain(p.color, 0.7))).position.set(s * w0 * 0.45, h0 * 0.36, 0);
      break;
    }
    case 'dtable': {
      const top = add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.035, d0), plain(p.color, 0.5)));
      top.position.y = h0 * 0.9;
      for (const [dx, dz] of [[-0.22, -0.14], [0.22, -0.14], [-0.22, 0.14], [0.22, 0.14]]) {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.018, h0 * 0.9, 0.018), plain(p.accent, 0.6))).position.set(dx * w0 / 0.5 * 0.5, h0 * 0.45, dz * d0 / 0.3 * 0.5);
      }
      break;
    }
    case 'pot': {
      const pot = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.3, w0 * 0.27, h0 * 0.6, 16), plain(p.color, 0.25, 0.7)));
      pot.position.y = h0 * 0.3;
      const lid = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.31, w0 * 0.31, h0 * 0.06, 16), plain('#8a8a90', 0.25, 0.75)));
      lid.position.y = h0 * 0.63;
      const knob = add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), plain('#2a2a2e', 0.4)));
      knob.position.y = h0 * 0.68;
      break;
    }
    case 'tableware': {
      for (let i = 0; i < 4; i++) {
        const plate = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.45 - i * 0.01, w0 * 0.4 - i * 0.01, 0.012, 20), plain('#f4f2ec', 0.35)));
        plate.position.y = 0.008 + i * 0.014;
      }
      break;
    }

    /* ── 서점 · 문구 · 토이 (낱권/패키지 디테일) ───────────────────── */
    case 'book': {
      // 낱권 책 여러 권 — 색이 다른 책등 + 제목 띠 + 표지 라벨
      const cols = ['#8a2a34', '#2b4a6a', '#c9a45c', '#3a5a3a', '#6a4a8a', '#a8405c', '#2a2a2e', '#5a7a8a'];
      const n = Math.max(3, Math.min(6, Math.round(w0 / 0.045)));
      const bw = w0 / n;
      for (let i = 0; i < n; i++) {
        const h = h0 * (0.84 + ((i * 7) % 5) * 0.034);
        const book = add(new THREE.Mesh(new THREE.BoxGeometry(bw * 0.88, h, d0 * 0.94), plain(cols[(i * 3 + p.name.length) % cols.length], 0.78)));
        book.position.set(-w0 / 2 + bw * (i + 0.5), h / 2, 0);
        if (i % 4 === 2) book.rotation.z = 0.03;
        const band = add(new THREE.Mesh(new THREE.BoxGeometry(bw * 0.9, h * 0.05, d0 * 0.96), plain('#efe4cc', 0.72)));
        band.position.set(book.position.x, h * 0.72, 0);
        if (i % 2 === 0) {
          const lbl = add(new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.66, h * 0.2), labelMat(p, 0.85)));
          lbl.position.set(book.position.x, h * 0.4, d0 * 0.47 + 0.004);
        }
      }
      break;
    }
    case 'notebook': {
      const cover = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.62)));
      cover.position.y = h0 / 2;
      const pages = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.95, h0 * 0.95, d0 * 0.76), plain('#f6f1e4', 0.88)));
      pages.position.set(0.004, h0 / 2, 0);
      const band = add(new THREE.Mesh(new THREE.BoxGeometry(0.009, h0 * 0.99, d0 * 1.05), plain(p.accent, 0.55)));
      band.position.set(w0 * 0.3, h0 / 2, 0);
      const title = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.56, h0 * 0.14), labelMat(p, 0.82)));
      title.position.set(-w0 * 0.06, h0 * 0.68, d0 / 2 + 0.003);
      break;
    }
    case 'figure': {
      // 창이 뚫린 피규어 패키지 + 안쪽 피규어 실루엣
      const skin = plain('#f0d6be', 0.65);
      const bodyM = plain(p.accent, 0.45);
      add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0 * 0.3), plain(p.color, 0.62))).position.set(0, h0 / 2, -d0 * 0.34);
      add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.012, d0), plain(p.color, 0.62))).position.set(0, 0.006, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(w0, 0.02, d0), plain(p.color, 0.62))).position.set(0, h0 - 0.01, 0);
      for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.012, h0, d0), plain(p.color, 0.62))).position.set(sx * (w0 / 2 - 0.006), h0 / 2, 0);
      const head = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.15, 10, 8), skin));
      head.position.set(0, h0 * 0.62, 0);
      const torso = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.16, w0 * 0.22, h0 * 0.3, 10), bodyM));
      torso.position.set(0, h0 * 0.36, 0);
      for (const sx of [-1, 1]) {
        const arm = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.045, w0 * 0.05, h0 * 0.24, 8), bodyM));
        arm.position.set(sx * w0 * 0.2, h0 * 0.4, 0); arm.rotation.z = sx * 0.35;
        const leg = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.05, w0 * 0.05, h0 * 0.16, 8), plain('#2a2a2e', 0.6)));
        leg.position.set(sx * w0 * 0.09, h0 * 0.14, 0);
      }
      const base = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.26, w0 * 0.28, 0.012, 14), plain('#2a2a2e', 0.5)));
      base.position.y = 0.014;
      const win = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.9, h0 * 0.84, 0.004), new THREE.MeshPhysicalMaterial({ color: 0xdceaf2, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false })));
      win.position.set(0, h0 * 0.5, d0 * 0.5);
      const capTag = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.8, h0 * 0.11), labelMat(p, 0.8)));
      capTag.position.set(0, h0 * 0.94, d0 * 0.51);
      break;
    }
    case 'boardgame': {
      const b = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), plain(p.color, 0.72)));
      b.position.y = h0 / 2;
      const lid = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 1.02, h0 * 0.24, d0 * 1.02), plain(shadeHex(p.color, 0.86), 0.66)));
      lid.position.y = h0 * 0.9;
      const art = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.76, h0 * 0.54), labelMat(p, 0.75)));
      art.position.set(0, h0 * 0.44, d0 / 2 + 0.003);
      for (const sx of [-1, 1]) {
        const edge = add(new THREE.Mesh(new THREE.BoxGeometry(0.014, h0 * 0.2, d0 * 1.02), plain(p.accent, 0.4, 0.4)));
        edge.position.set(sx * w0 / 2, h0 * 0.1, 0);
      }
      const dice = add(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), plain('#f6f1e4', 0.5)));
      dice.position.set(w0 * 0.34, h0 + 0.012, 0); dice.rotation.set(0.4, 0.7, 0.2);
      break;
    }
    case 'plush': {
      const fur = plain(p.color, 0.95);
      const body = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.34, 12, 10), fur));
      body.scale.set(1, 1.12, 0.92); body.position.y = h0 * 0.34;
      const head = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.3, 12, 10), fur));
      head.position.y = h0 * 0.76;
      for (const sx of [-1, 1]) {
        const ear = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.1, 8, 6), fur));
        ear.scale.set(1, 1.2, 0.6); ear.position.set(sx * w0 * 0.19, h0 * 0.96, 0);
        const arm = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.12, 8, 6), fur));
        arm.scale.set(0.8, 1.25, 0.8); arm.position.set(sx * w0 * 0.34, h0 * 0.36, 0.02);
        const eye = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.035, 6, 5), plain('#20201e', 0.4)));
        eye.position.set(sx * w0 * 0.1, h0 * 0.8, w0 * 0.26);
      }
      const nose = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.045, 8, 6), plain(shadeHex(p.color, 0.7), 0.6)));
      nose.position.set(0, h0 * 0.72, w0 * 0.3);
      const ribbon = add(new THREE.Mesh(new THREE.TorusGeometry(w0 * 0.07, w0 * 0.02, 6, 12), plain(p.accent, 0.6)));
      ribbon.position.set(0, h0 * 0.92, w0 * 0.16);
      break;
    }
    case 'teabox': {
      const box = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.72, d0), plain(p.color, 0.6)));
      box.position.y = h0 * 0.36;
      const lid = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 1.04, h0 * 0.12, d0 * 1.04), plain(shadeHex(p.color, 1.1), 0.5)));
      lid.position.y = h0 * 0.76;
      const ribbon = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.12, h0 * 0.86, d0 * 1.06), plain(p.accent, 0.45, 0.3)));
      ribbon.position.y = h0 * 0.43;
      const lbl = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.62, h0 * 0.2), labelMat(p, 0.8)));
      lbl.position.set(0, h0 * 0.42, d0 / 2 + 0.004);
      break;
    }
    case 'belt': {
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(w0 * 0.32, 0.012, 8, 24), plain(p.color, 0.5)));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.02;
      const ring2 = add(new THREE.Mesh(new THREE.TorusGeometry(w0 * 0.28, 0.012, 8, 24), plain(shadeHex(p.color, 0.9), 0.5)));
      ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.034;
      const buckle = add(new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.026), plain(p.accent, 0.3, 0.85)));
      buckle.position.set(w0 * 0.3, 0.045, 0);
      const pin = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 0.004), plain('#c9c4b8', 0.3, 0.9)));
      pin.position.set(w0 * 0.3, 0.05, 0.012);
      break;
    }
    case 'pen': {
      const caseBox = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.52, d0), plain('#2a2a2e', 0.5)));
      caseBox.position.y = h0 * 0.26;
      const inset = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.9, h0 * 0.1, d0 * 0.7), plain('#4a3428', 0.7)));
      inset.position.y = h0 * 0.5;
      const pen = add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, w0 * 0.82, 10), plain(p.color, 0.28, 0.35)));
      pen.rotation.z = Math.PI / 2; pen.position.y = h0 * 0.58;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, w0 * 0.26, 10), plain(p.accent, 0.3, 0.7)));
      cap.rotation.z = Math.PI / 2; cap.position.set(-w0 * 0.3, h0 * 0.58, 0);
      const clip = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.16, 0.003, 0.003), plain(p.accent, 0.25, 0.85)));
      clip.position.set(-w0 * 0.3, h0 * 0.62, 0.006);
      break;
    }
    case 'carton': {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0 * 0.8, d0), plain('#f7f4ec', 0.6)));
      body.position.y = h0 * 0.4;
      for (const sx of [-1, 1]) {
        const roof = add(new THREE.Mesh(new THREE.BoxGeometry(w0 * 0.8, w0 * 0.52, d0 * 0.98), plain('#f7f4ec', 0.6)));
        roof.position.set(sx * w0 * 0.2, h0 * 0.9, 0); roof.rotation.z = sx * 0.62;
      }
      const lbl = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.86, h0 * 0.4), labelMat(p, 0.7)));
      lbl.position.set(0, h0 * 0.44, d0 / 2 + 0.003);
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.11, w0 * 0.11, 0.012, 10), plain(p.accent, 0.5)));
      cap.position.set(w0 * 0.22, h0 * 0.99, 0);
      break;
    }
    case 'lipbalm': {
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.42, w0 * 0.42, h0 * 0.72, 12), labelMat(p, 0.5)));
      body.position.y = h0 * 0.36;
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.46, w0 * 0.46, h0 * 0.3, 12), plain(p.accent, 0.4)));
      cap.position.y = h0 * 0.86;
      break;
    }
    case 'cap': {
      const crown = add(new THREE.Mesh(new THREE.SphereGeometry(w0 * 0.3, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), plain(p.color, 0.8)));
      crown.scale.set(1, 0.85, 1); crown.position.y = h0 * 0.18;
      const brim = add(new THREE.Mesh(new THREE.CylinderGeometry(w0 * 0.42, w0 * 0.42, 0.008, 18, 1, false, 0, Math.PI), plain(shadeHex(p.color, 0.92), 0.8)));
      brim.position.set(0, h0 * 0.16, w0 * 0.16); brim.scale.z = 0.6;
      const button = add(new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), plain(p.accent, 0.6)));
      button.position.y = h0 * 0.42;
      const logo = add(new THREE.Mesh(new THREE.PlaneGeometry(w0 * 0.2, h0 * 0.16), labelMat(p, 0.8)));
      logo.position.set(0, h0 * 0.24, w0 * 0.29);
      break;
    }
    default: {
      const body = add(new THREE.Mesh(new THREE.BoxGeometry(w0, h0, d0), labelMat(p, 0.6)));
      body.position.y = h0 / 2;
    }
  }
  // 실사형 GLB 가 있으면 그 인스턴스로 교체(준비 전엔 위 코드 메시가 그대로 폴백으로 보인다)
  if (p.glbKey) attachProductGLB(root, p.glbKey, p.size, p.glbFit || {});
  return root;
}

/* ---------- 계산대 벨트 상품 — 실제 상품 메시 + 가격표 ---------- */
const beltTagCache = new Map();
function beltTagTex(p, price) {
  const key = p.id + '|' + price;
  if (beltTagCache.has(key)) return beltTagCache.get(key);
  const W = 512, H = 160, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  const r = 26;
  x.beginPath(); x.moveTo(8 + r, 8); x.lineTo(W - 8 - r, 8); x.quadraticCurveTo(W - 8, 8, W - 8, 8 + r);
  x.lineTo(W - 8, H - 8 - r); x.quadraticCurveTo(W - 8, H - 8, W - 8 - r, H - 8);
  x.lineTo(8 + r, H - 8); x.quadraticCurveTo(8, H - 8, 8, H - 8 - r);
  x.lineTo(8, 8 + r); x.quadraticCurveTo(8, 8, 8 + r, 8); x.closePath();
  x.fillStyle = '#fbf7ec'; x.fill();
  x.lineWidth = 8; x.strokeStyle = '#c9a45c'; x.stroke();
  x.fillStyle = '#2a2620'; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.font = '700 38px "Pretendard","Apple SD Gothic Neo",sans-serif';
  let name = p.short || p.name;
  while (name.length > 1 && x.measureText(name).width > W - 52) name = name.slice(0, -1);
  x.fillText(name, 26, 52);
  x.fillStyle = '#9b3a1c'; x.font = '800 54px "Pretendard","Apple SD Gothic Neo",sans-serif';
  x.fillText('₩' + Math.round(price).toLocaleString('ko-KR'), 26, 112);
  const t = textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
  beltTagCache.set(key, t);
  return t;
}

/* 벨트 위에 놓이는 상품 — 흰/빨간 상자 대신 실제 상품 형태(라벨·색상)로 키우고 앞에 가격표를 세운다.
   반환 그룹은 밑면이 y=0, 중심이 x/z=0, 라벨이 +z(계산원 쪽)을 향한다. */
export function buildBeltProduct(p, price) {
  const root = new THREE.Group();
  const item = buildItemMesh(p);
  item.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  const bb = new THREE.Box3().setFromObject(item);
  const size = bb.getSize(new THREE.Vector3());
  const maxW = Math.max(size.x, size.z, 1e-4), maxH = Math.max(size.y, 1e-4);
  const sc = Math.min(0.22 / maxW, 0.28 / maxH, 3.6);
  item.scale.setScalar(sc);
  item.position.set(-(bb.min.x + bb.max.x) * 0.5 * sc, -bb.min.y * sc, -(bb.min.z + bb.max.z) * 0.5 * sc);
  root.add(item);
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.066),
    new THREE.MeshBasicMaterial({ map: beltTagTex(p, price), transparent: true }),
  );
  tag.position.set(0, 0.04, 0.14);
  tag.rotation.x = -Math.PI / 3;
  root.add(tag);
  root.userData.beltProduct = { id: p.id, size: [+(size.x * sc).toFixed(3), +(size.y * sc).toFixed(3), +(size.z * sc).toFixed(3)] };
  return root;
}

function shadeHex(hex, f) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const thumbCache = new Map();
export function productThumb(p) {
  if (!thumbCache.has(p.id)) thumbCache.set(p.id, productLabelCanvas(p).toDataURL('image/jpeg', 0.82));
  return thumbCache.get(p.id);
}

export const STAGE_LABEL = { starter: '1F 뷰티', fashion: '1F 명품관', food: '1F 델리·카페', floor2: '2F 패션관', floor3: '3F 리빙·가전', floor4: '4F 컬처·키즈', b1: 'B1 푸드·식품' };

/* P0-04: 상품 ID 유일성 · 번역/GLB/브랜드/매대 참조 무결성 자동 검사 (모듈 로드 시 1회) */
export function validateProductData() {
  const ids = new Set(); const dup = [];
  for (const p of PRODUCTS) { if (ids.has(p.id)) dup.push(p.id); ids.add(p.id); }
  const noEn = PRODUCTS.filter((p) => !EN[p.id]).map((p) => p.id);
  const orphanEn = Object.keys(EN).filter((k) => !ids.has(k));
  const glbKeys = Object.keys(PRODUCT_GLB || {});
  const orphanGlb = glbKeys.filter((k) => !ids.has(k));
  const noGlb = PRODUCTS.filter((p) => p.glbKey && !Object.values(PRODUCT_GLB).some((v) => v[0] === p.glbKey)).map((p) => p.id);
  const badBrand = [];
  for (const b of BRANDS) for (const pid of b.products || []) {
    if (!ids.has(pid)) badBrand.push(`${b.id}:${pid}(missing)`);
    else if (BY_ID[pid].brand !== b.id) badBrand.push(`${b.id}:${pid}(brand=${BY_ID[pid].brand})`);
  }
  const badBooth = [];
  for (const bo of BOOTHS) {
    for (const lv of bo.levels || []) if (!ids.has(lv.pid)) badBooth.push(`${bo.id}:${lv.pid}`);
    if (bo.island && !ids.has(bo.island.pid)) badBooth.push(`${bo.id}:island:${bo.island.pid}`);
  }
  const noBrand = PRODUCTS.filter((p) => !BRAND_BY_ID[p.brand]).map((p) => p.id);
  const ok = dup.length === 0 && noEn.length === 0 && orphanEn.length === 0 && orphanGlb.length === 0 && badBrand.length === 0 && badBooth.length === 0 && noBrand.length === 0;
  return { ok, count: PRODUCTS.length, dup, noEn, orphanEn, orphanGlb, noGlb, badBrand, badBooth, noBrand,
    hasMakeupCushion: !!BY_ID.makeup_cushion, hasLinenCushion: !!BY_ID.linen_cushion, hasLegacyCushion: !!BY_ID.cushion };
}
export const PRODUCT_DATA_AUDIT = validateProductData();
if (!PRODUCT_DATA_AUDIT.ok) console.error('[products] 상품 ID·참조 무결성 오류', PRODUCT_DATA_AUDIT);
export { L };
